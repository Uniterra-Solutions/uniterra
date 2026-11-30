# @deepseek-ai/dsh-llm-retry

<!-- study:begin -->
## Scope

The retry executor for model requests that already failed on an agent step. This package owns no policy: each
provider adapter's `retryPolicy` (resolved by `@deepseek-ai/dsh-llm`) is executed here on the agent loop's
`agent/request-error` waterfall. A caller gets one of two outcomes for the failed step: the step re-runs inside
the same open turn after a durable, cancellable backoff — with `llm/retry` and `llm/retry-started` in the session
log and the wait recorded as `delayMs` — or the original failure is raised and the turn ends. The package also
owns the `llmRetry` session projection that carries the per-step retry count and `retryId` chain, and exports the
`RetryId` brand for the event payloads. Direct `ctx.llm.stream()` callers are unaffected: recovery exists only at
the loop's step boundary.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin mount | cordis.yml entry `- name: '@deepseek-ai/dsh-llm-retry'`; function plugin exporting `name`/`inject`/`Config`/`apply`, no config keys | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:120` |
| waterfall listener `agent/request-error` | loop dispatch: `dispatch.waterfall('agent/request-error', { agent, turn, step, provider, failure, retryPolicy, signal }, () => undefined)` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:240` |
| session projection `llmRetry` | registered as `{ key: 'llmRetry', stateVersion: 1 }`; read in-package via `handle.stateOf(agent.session)` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:122` |
| exported brand `RetryId` | `RetryId(id)` → the same `string`, branded; no validation | `vendor/dsh-harness/packages/llm/llm-retry/src/brand.ts:11` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no provider policy | the failed request stays terminal: the listener returns `next()`'s value, no timer starts and no `llm/retry` is appended; the loop raises `LlmError.fromFailure` and the turn ends | `policy === undefined` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:194` | a failure raised before any adapter served the request, so the payload carries `retryPolicy: undefined` | default path; `cross: dsh-agent-loop` builds the payload (`vendor/dsh-harness/packages/core/agent-loop/src/agent.ts:555`) and `dsh-llm` resolves the policy |
| `B02` | normal mode: code not eligible | delegates: no timer, no event, the step fails | `!policy.retryableCodes.includes(failure.code)` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:212` | an `AUTHENTICATION` failure under the default eligible set | eligible codes and the default list are owned by `dsh-llm` (`vendor/dsh-harness/packages/llm/llm/src/retry-policy.ts:19`); `cross: dsh-llm` |
| `B03` | normal mode: budget exhausted | delegates once the projected count reaches `maxRetries`; the step fails and its partial output is not committed | `policy.mode === 'normal' && previousRetry >= policy.maxRetries` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:220` | `maxRetries: 1` and a second `RATE_LIMIT` failure in the same step | `previousRetry` comes from the projection keyed by provider and policy key (`:217-219`); `maxRetries: 0` makes the first eligible failure delegate |
| `B04` | always mode: downstream retry honoured | the downstream listener's `{ kind: 'retry' }` is returned to the loop with no local timer and no `llm/retry` event | `downstream.type === 'decision' && downstream.decision?.kind === 'retry'` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:209` | a second `agent/request-error` listener that owns a specialized recovery | always mode settles `next()` first (`:201`); its payload omits `maxRetries` (`:173-183`); waterfall order is owned by `dsh-agent-loop`, `cross: dsh-agent-loop` |
| `B05` | always mode: downstream failure swallowed | the downstream throw is logged as a warning and local unbounded backoff still schedules a retry | `downstream.type === 'error'` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:203` | a downstream listener that throws instead of deciding | `settleDownstream` converts the throw to `{ type: 'error' }` (`:54-56`); observable as "retried anyway" |
| `B06` | provider hint caps the wait | the wait equals the provider's instruction verbatim and is recorded as `delayMs` in `llm/retry` | `failure.providerRetryAfterMs !== undefined` and `Number.isFinite(failure.providerRetryAfterMs)` and `failure.providerRetryAfterMs > 0` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:224` | `retry-after: 2` with `maxDelayMs` 10000 → `delayMs: 2000` | the over-cap check at `:227` must also pass; the assignment is `:231`; a `0`, `NaN`, or non-finite hint falls through to `B09` |
| `B07` | normal mode: over-cap hint delegates | the provider asked for more than `maxDelayMs`: no retry is scheduled, the step fails | `failure.providerRetryAfterMs > policy.maxDelayMs` and `policy.mode === 'normal'` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:228` | `retry-after: 60` with `maxDelayMs` 10000 | outer predicate at `:227`; test `delegates an over-cap instruction` |
| `B08` | always mode: over-cap hint falls back | the over-cap instruction is ignored and the retry is scheduled after local jittered backoff | `failure.providerRetryAfterMs > policy.maxDelayMs` and `policy.mode === 'always'` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:229` | always mode with `retry-after: 60` and `maxDelayMs` 10000 | predicates at `:197` and `:227`; local value assigned at `:229`, so always mode cannot terminate on a provider instruction |
| `B09` | local capped jittered backoff | the recorded `delayMs` is `initialDelayMs × 2^(retry-1)` clamped to `maxDelayMs`, scaled by the symmetric jitter factor and clamped again | `Math.min(config.initialDelayMs * 2 ** exponent, config.maxDelayMs)` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:61` | `initialDelayMs: 500`, `jitterRatio: 0.1`, third attempt → 2000 ms scaled by 0.9–1.1, clamped by `:63` | chosen when the provider sent no usable hint (`:233-234`); `exponent` is `retry - 1` capped at 1024 (`:60`), so the first wait is about `initialDelayMs` |
| `B10` | cancelled or disposed before scheduling | the listener returns `undefined`: no event is appended, no timer starts, and the loop raises the original failure | `signal.aborted \|\| ctx.fiber.uid === null \|\| lifetime.signal.aborted` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:196` | the turn is cancelled while the listener awaits projection registration | the guard runs after `await projectionReady` (`:195`); `ctx.fiber.uid === null` means the plugin fiber was disposed |
| `B11` | wait aborted after the event | `llm/retry` is already durable but no `llm/retry-started` is appended and the step fails — a scheduled retry that never started | `!await cancellableDelay(delayMs, fusedSignal)` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:185` | the turn is cancelled during backoff | abort resolves `false` at `:90-93`; `fusedSignal` merges turn signal and plugin lifetime (`:159`); test `lets turn cancellation win during backoff without opening another step` |
| `B12` | stale callback after disposal fails closed | a waterfall callback captured before disposal returns `undefined` without entering `recover()`: no event and no downstream policy runs | `if (lifetime.signal.aborted)` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:247` | a listener captured by an earlier waterfall, invoked after the plugin fiber disposed | test `fails a captured callback after disposal without entering downstream policy`; disposal aborts then drains (`:251-255`) |
| `B13` | retry budget resets per step | the per-step count and `retryId` chain are cleared: the next failure in a new step starts at retry 1 with a freshly minted id | `if (event.type === 'step/start' \|\| event.type === 'turn/end')` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:128` | a retried step succeeds, the next step fails → new `retryId`, `retry: 1` | state is keyed by provider and policy key (`:130`, `:79-81`); the id is reused within a chain (`:222`) |
| `B14` | executor config rejected | plugin activation throws before the listener is installed, so no recovery is available for any provider | `if (key === 'retryPolicy')` | `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:33` | `retryPolicy: { mode: always }` under the `@deepseek-ai/dsh-llm-retry` entry → `llm-retry: retryPolicy belongs under each provider configuration` | any other key throws `unknown key "<key>"` (`:36`); only the first key is reported (`:31`); `Config` is an empty object schema (`:28`) |

Conditionals deliberately excluded: the projection dedupe guard `entry?.retry === event.data.retry && entry.retryId === event.data.retryId`
(`vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:132`) only makes re-applying a logged event idempotent, which no caller observes on a
live run; `event.type !== 'llm/retry'` (`:129`) keeps unrelated events from mutating state; `internals.random ?? Math.random` (`:136`) is a
deterministic test hook, not a config surface; and `const exponent = Math.min(retry - 1, 1024)` (`:60`) only differs after 1025 retries in
always mode, which no policy setting bounds but no realistic deployment reaches.

## Selection paths

```mermaid
flowchart TD
  E1(["mount '@deepseek-ai/dsh-llm-retry'<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:120"])
  E2(["agent/request-error waterfall<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:240"])
  E3(["projection 'llmRetry' apply()<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:122"])
  C2{"if (key === undefined) return<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:32"}
  C1{"if (key === 'retryPolicy')<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:33"}
  B14["B14 activation throws"]
  X1(["activation proceeds, empty executor config"])
  P12{"if (lifetime.signal.aborted)<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:247"}
  B12["B12 stale callback returns undefined"]
  P0{"if (policy === undefined) return next()<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:194"}
  B01["B01 no provider policy: delegate"]
  P1{"if (signal.aborted || ctx.fiber.uid === null || lifetime.signal.aborted) return<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:196"}
  B10["B10 cancelled or disposed before scheduling"]
  P2{"if (policy.mode === 'always')<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:197"}
  S1["settleDownstream(next)<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:201"]
  P3{"if (downstream.type === 'error')<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:203"}
  B05["B05 downstream failure swallowed, retry follows"]
  P5{"if (downstream.type === 'decision' && downstream.decision?.kind === 'retry')<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:209"}
  B04["B04 downstream retry decision returned"]
  P4{"!policy.retryableCodes.includes(failure.code)<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:212"}
  B02["B02 code not eligible: delegate"]
  P6{"if (policy.mode === 'normal' && previousRetry >= policy.maxRetries) return next()<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:220"}
  B03["B03 normal budget exhausted: delegate"]
  A(["retry admitted<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:216"])
  P7{"if (failure.providerRetryAfterMs > policy.maxDelayMs)<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:227"}
  P8{"if (policy.mode === 'normal') return next()<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:228"}
  B07["B07 over-cap hint in normal mode: delegate"]
  P9{"failure.providerRetryAfterMs !== undefined<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:224"}
  B06["B06 provider hint caps the wait"]
  B08["B08 over-cap hint in always mode: local backoff"]
  B09["B09 local capped jittered backoff"]
  W{"if (!await cancellableDelay(delayMs, fusedSignal)) return<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:185"}
  B11["B11 wait aborted after llm/retry"]
  X2(["llm/retry-started appended, return { kind: 'retry' }<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:186"])
  P13{"if (event.type === 'step/start' || event.type === 'turn/end') return {}<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:128"}
  B13["B13 retry budget and retryId reset"]
  X3(["state kept for other event types<br/>vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:129"])
  E1 --> C2
  C2 -- "no keys" --> X1
  C2 -- "key defined" --> C1
  C1 -- "yes" --> B14
  C1 -- "no" --> X1
  E2 --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P0
  P0 -- "yes" --> B01
  P0 -- "no" --> P1
  P1 -- "yes" --> B10
  P1 -- "no" --> P2
  P2 -- "always" --> S1
  S1 --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> A
  P2 -- "normal" --> P4
  P4 -- "yes" --> B02
  P4 -- "no" --> P6
  P6 -- "yes" --> B03
  P6 -- "no" --> A
  A -- "delay source" --> P7
  P7 -- "yes" --> P8
  P8 -- "yes" --> B07
  P8 -- "no" --> B08
  P7 -- "no" --> P9
  P9 -- "yes" --> B06
  P9 -- "no" --> B09
  A -- "wait outcome" --> W
  W -- "aborted" --> B11
  W -- "elapsed" --> X2
  E3 --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> X3
```

## Invariants and traps

- Durable before wait, and the pair is ordered: `llm/retry` is appended before the timer starts, `llm/retry-started` only after the wait elapses, so an aborted wait leaves a scheduled event with no started event — enforced at `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:184-187`.
- Disposal order is abort-then-drain: the listener is removed, `lifetime.abort()` runs, then `Promise.allSettled([...active])` waits for every delegated recovery — enforced at `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:251-255` with the tracker at `:140-144`. Reordering lets a delegated `next()` outlive the fiber.
- In always mode the always payload has no `maxRetries` field (`vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:173-183`); adding one would make the always event a superset the projection does not expect.
- `retryPolicyKey` hashes only mode and backoff fields in always mode (`vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:66-77`), so layered config that retains `maxRetries`/`retryableCodes` after switching to `always` does not split the retry chain. A new normal-only field added to the `normal` hash alone would silently create two chains for one step.
- The recorded `delayMs` never exceeds `maxDelayMs` on the local path — clamped at `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:61` and again at `:63` — while an over-cap provider hint is never clamped in normal mode; it delegates (`:228`).
- The projection is `stateVersion: 1` and idempotent for a repeated `llm/retry` — `vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:123-133`; changing the recorded payload requires a version bump, `cross: dsh-session-projection`.
- `RetryId` brands a bare string with no validation (`vendor/dsh-harness/packages/llm/llm-retry/src/brand.ts:11-13`) — not enforced; an event payload can carry any string as a chain id.
- Retry counts reset per step, never per turn (`vendor/dsh-harness/packages/llm/llm-retry/src/index.ts:128`), which is why the loop's `continue` re-runs the failed step without re-entering `step/start`.
- Nothing here is model-visible: `llm/retry` is declared a non-surface record (`vendor/dsh-harness/packages/llm/llm-retry/src/types.ts:8`) — not enforced by any filter in this package; it relies on the session projection not surfacing the event.

## Verify

```sh
# from vendor/dsh-harness
pnpm exec vitest run packages/llm/llm-retry/tests/retry.spec.ts            # policy, budget, Retry-After, cancellation
pnpm exec vitest run packages/llm/llm-retry/tests                           # whole package, incl. Loader composition and JSONL persistence
pnpm run typecheck                                                          # compiler face for the package
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds translated JSON only, and
the retry policy itself is a sibling unit (`vendor/dsh-harness/packages/llm/llm`), not a nested root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/llm/llm-retry`
<!-- study:end -->
