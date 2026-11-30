# @deepseek-ai/dsh-session-title-llm

<!-- study:begin -->
## Scope

This package is the shared execution policy that model-backed session-title providers plug into. A provider
builds the system prompt, user input, source-message attribution, reasoning selection, and output
interpretation; `executeSessionTitleLlm` resolves the auxiliary model route, validates the declared execution
controls, rejects prepared input above `maxInputBytes` instead of truncating it, holds the request to
`maxOutputTokens` and `timeoutMs`, keeps the caller's cancellation effective through streaming, appends the
exact model-visible request as `session/title-llm-request`, and returns assembled content blocks plus a
terminal finish. It never chooses title wording and never accepts or rejects the title text: `stop`,
`tool-calls`, and `max-tokens` are handed back to the provider. Nothing here is a plugin — the package exports
functions, a Loader schema, an event type, and one error code.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `executeSessionTitleLlm` | called from a `ctx.sessionTitle` provider's `generate(request)` with `(ctx, config, request, titleProvider, prepared)` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:236` |
| exported fn `resolveSessionTitleLlmConfig` | `resolveSessionTitleLlmConfig(config)` once per provider, before the first request | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:120` |
| Loader schema `SessionTitleLlmConfigSchema` / `SessionTitleLlmConfigFields` | the provider plugin's `config:` block in `cordis.yml`, and direct-construction validation in tests | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:97` |
| session event `session/title-llm-request` | read back with `session.snapshotEvents()` or the session log; appended by the executor | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:63` |
| exported const `SESSION_TITLE_TIMEOUT_CODE` | `error.code === SESSION_TITLE_TIMEOUT_CODE` to tell a deadline from a caller abort | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:68` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | caller cancellation | `executeSessionTitleLlm` rejects with the caller's own `signal.reason`; no dispatch, and an abort before the record leaves no `session/title-llm-request` event | `request.signal.throwIfAborted()` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:243` | `controller.abort(new Error('caller stopped'))` before the call → rejects `caller stopped` | re-checked at `:282`, `:285`, `:288`, so a mid-stream or post-stream abort also rejects; the record then exists (`vendor/dsh-harness/packages/session/session-title-llm/tests/llm.spec.ts:549`) |
| `B02` | empty attribution | rejects `session-title-llm: at least one source message is required`; no record, no dispatch | `prepared.messageSeqs.length === 0` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:244` | provider passes `prepared(..., { messageSeqs: [] })` | the check runs after the abort guard, so a cancelled call reports cancellation, not empty attribution |
| `B03` | input over byte cap | rejects `input is {inputBytes} bytes, exceeding maxInputBytes {maxInputBytes}`; no record, no dispatch | `inputBytes > config.maxInputBytes` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:248` | `maxInputBytes: 20` with input `'x'.repeat(21)` | `inputBytes` is `Buffer.byteLength(prepared.input, 'utf8')` (`:247`), so the boundary is bytes not code units (`vendor/dsh-harness/packages/session/session-title-llm/tests/llm.spec.ts:276`) |
| `B04` | explicit route override | both the dispatched request and the logged `route` field use the configured pair, ignoring the session's logged header route | `config.provider !== undefined && config.model !== undefined` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:188` | config `{ provider: 'explicit-route', model: 'explicit-model' }` in a session whose header route is `current-route` → the request reaches `explicit-route` | needs an adapter registered under the explicit provider or `B07` fires |
| `B05` | no logged route | rejects `no logged request route is available; configure provider and model together`; no record, no dispatch | `request.route === undefined` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:191` | `requestWithoutRoute` — session with no `request/header` and no override pair (`vendor/dsh-harness/packages/session/session-title-llm/tests/llm.spec.ts:417`) | `route` is read from the provider's `SessionTitleProviderRequest`, not re-derived from the log here |
| `B06` | logged-route default | uses `request.route`; the logged `route` field equals the header route | `return request.route` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:194` | no `provider`/`model` in config, header route `{ current-route, current-model }` | default of `resolveRoute`; without the pair and without a header route, `B05` fires instead |
| `B07` | unregistered route | preparation rejects with a `LlmError` whose `code` is `NO_ADAPTER`, before the `session/title-llm-request` record and before any stream event | `!registration` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1037` | route `explicit-route` with no registered adapter → rejects `NO_ADAPTER`, `llm/stream` never fires | `cross:` delegated to `dsh-llm`; local call site is `ctx.llm.prepareCall(...)` at `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:258`, and the record is appended only after preparation resolves (`:273`) |
| `B08` | provider-selected reasoning | the dispatched request carries `reasoningEffort` when the selector returns one and omits the field when it returns `undefined`; the logged event mirrors the resolved effort | `effort === undefined` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:263` | selector `model.reasoning?.efforts[0]?.id` over `['off','low','high','max']` → `reasoningEffort: 'off'`; a selector returning `undefined` → no field | the executor never picks an effort; the log spread repeats the same omission test at `:280` |
| `B09` | deadline expired | rejects with a `TimeoutReason` carrying `code: 'SESSION_TITLE_TIMEOUT'` and `timeoutMs`, even when the adapter ignores abort signals | `callDeadline.signal.throwIfAborted()` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:285` | `timeoutMs: 10` with a 20 ms delayed success stream → rejects at 10 ms (`vendor/dsh-harness/packages/session/session-title-llm/tests/llm.spec.ts:522`) | `cross:` the timer is armed by `deadline` (`vendor/dsh-harness/packages/util/timeout/src/index.ts:113`), created at `src/index.ts:256`; also re-checked at `:282` and after the loop at `:288` |
| `B10` | accepted finish | resolves `{ blocks, finish, model }`; the provider receives the terminal kind and the assembled blocks and decides acceptance | `case 'stop':` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:206` | stream ends `{ type: 'finish', reason: { kind: 'stop' } }` → `finish.kind === 'stop'`, blocks `[{ type: 'text', text: '  五个字标题  ' }]` | default path of the entry point; `tool-calls` (`:207`) and `max-tokens` (`:208`) return identically, blocks included |
| `B11` | operational finish | rejects with an `Error` whose `message` is `finish.failure.message` and whose `code` is `finish.failure.code`; the `session/title-llm-request` record already exists | `case 'error':` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:210` | finish `{ kind: 'error', failure: { message: 'provider failed', code: 'SERVER' } }` → rejects `{ message: 'provider failed', code: 'SERVER' }` | `aborted` (`:211`) takes the same arm; the record survives because logging at `:273` precedes `call.stream` at `:284` |
| `B12` | config accepted | returns a deep-frozen copy of the validated controls; no default is invented for any required field | `return deepFreeze({ ...value })` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:147` | `{ maxInputBytes: 1000, maxOutputTokens: 32, timeoutMs: 1000 }` | default of `resolveSessionTitleLlmConfig`; the frozen object is what a provider stores and passes back per request |
| `B13` | unknown config key | throws `session-title-llm: unknown config key "{key}"` | `!CONFIG_KEYS.has(key)` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:129` | `{ ...CONFIG, extra: true }` → throws `unknown config key "extra"` | the allowed set is the closed literal at `:100`; catches a typo the Loader schema would silently drop |
| `B14` | invalid limit | throws `session-title-llm: {name} must be a positive integer`, or `session-title-llm: timeoutMs must not exceed 2147483647` | `!Number.isInteger(value) \|\| value <= 0` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:110` | `maxInputBytes: 0`, `maxOutputTokens: 1.5`, `timeoutMs: 0` → all reject | second boundary is `value.timeoutMs > MAX_TIMER_DELAY_MS` (`:134`, 2 147 483 647 ms at `vendor/dsh-harness/packages/util/timeout/src/index.ts:25`); `assertPositiveInteger` is the only shared guard for the three limits |
| `B15` | unpaired or empty route | throws `provider and model must be supplied together`, or `provider and model overrides must be non-empty strings` | `hasProvider !== hasModel` | `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:139` | `{ ...CONFIG, provider: 'only-provider' }` and `{ ...CONFIG, model: 'only-model' }` both reject | the empty/non-string arm is the multi-line test at `:142`–`:146` (`typeof value.provider !== 'string'` at `:143`) |

Excluded, because the decision is not observable to a caller:

- `assertNever(finish, 'FinishReason')` (`vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:217`) — `finish.kind` is a closed union whose four arms are all handled above, and the line is marked `/* v8 ignore next */`; unreachable, exhaustiveness guard only.
- `if (candidate === null || typeof candidate !== 'object')` (`:124`) — reachable only by direct construction past the Loader schema, and it fails in the same way as `B13`–`B15` (throw before any request); omitted to keep the table at 15.
- `assembler.push(chunk)` per stream chunk (`:286`) and the `using` disposal of `callDeadline` (`:256`) — logging/assembly plumbing: the caller sees one assembled block list and a cleared timer, never a per-chunk outcome.

## Selection paths

```mermaid
flowchart TD
  E1(["executeSessionTitleLlm(ctx, config, request, titleProvider, prepared)<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:236"])
  P1{"request.signal.throwIfAborted()<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:243"}
  P2{"prepared.messageSeqs.length === 0<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:244"}
  P3{"inputBytes > config.maxInputBytes<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:248"}
  P4{"config.provider !== undefined && config.model !== undefined<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:188"}
  P5{"request.route === undefined<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:191"}
  B01["B01 caller cancellation"]
  B02["B02 empty attribution"]
  B03["B03 input over maxInputBytes"]
  B04["B04 explicit route override"]
  B05["B05 no logged route"]
  B06["B06 logged-route default"]
  D(["ctx.llm.prepareCall(route)<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:258"])
  P6{"!registration<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1037"}
  P7{"effort === undefined<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:263"}
  P8{"callDeadline.signal.throwIfAborted()<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:285"}
  P9{"switch (finish.kind)<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:205"}
  B07["B07 NO_ADAPTER"]
  B08["B08 provider-selected reasoning effort"]
  B09["B09 deadline expired"]
  B10["B10 accepted finish (default)"]
  B11["B11 operational finish failure"]
  E1 --> P1
  P1 -- "aborted" --> B01
  P1 -- "not aborted" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> B06
  B04 --> D
  B06 --> D
  D --> P6
  P6 -- "no registration" --> B07
  P6 -- "registration found" --> P7
  P7 -- "selector returned undefined" --> B08
  P7 -- "selector returned an effort" --> B08
  B08 --> P8
  P8 -- "deadline or caller abort" --> B09
  P8 -- "live" --> P9
  P9 -- "case 'stop' / case 'tool-calls' / case 'max-tokens'" --> B10
  P9 -- "case 'error' / case 'aborted'" --> B11
```

```mermaid
flowchart TD
  E2(["resolveSessionTitleLlmConfig(config)<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:120"])
  C1{"!CONFIG_KEYS.has(key)<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:129"}
  C2{"!Number.isInteger(value)<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:110"}
  C3{"hasProvider !== hasModel<br/>vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:139"}
  B13["B13 unknown config key"]
  B14["B14 invalid limit"]
  B15["B15 unpaired or empty route"]
  B12["B12 config accepted (default)"]
  E2 --> C1
  C1 -- "yes" --> B13
  C1 -- "no" --> C2
  C2 -- "yes" --> B14
  C2 -- "no" --> C3
  C3 -- "yes" --> B15
  C3 -- "no" --> B12
```

## Invariants and traps

- The `session/title-llm-request` record is appended at `vendor/dsh-harness/packages/session/session-title-llm/src/index.ts:273`, before `call.stream` at `:284`. Moving it after the dispatch drops the record for every `B11`/`B09` failure and breaks "model-visible ⟺ logged"; `vendor/dsh-harness/packages/session/session-title-llm/tests/llm.spec.ts:187` asserts the record exists at dispatch time.
- `maxTokens` is taken from `config.maxOutputTokens` only (`:257`) and spread first in the `prepareCall` argument, so a larger or smaller conversation cap in `request/header` cannot leak in — `vendor/dsh-harness/packages/session/session-title-llm/tests/llm.spec.ts:259`.
- The post-loop re-check at `:288` is what makes a stream that finishes after the deadline a failure; delete it and an abort-ignoring adapter can still return a title. Same for `:282` before dispatch.
- `GenerateOptions` is `deepFreeze`d (`:265`) and the input message is built fresh per call (`:252`), so a provider mutating `prepared` cannot alter what was logged for a prior call.
- `resolveSessionTitleLlmConfig` rejects unknown keys (`:129`) and freezes the result (`:147`), so a new control must be added in four places at once — `SessionTitleLlmConfig` (`:71`), `SessionTitleLlmConfigFields` (`:88`), `CONFIG_KEYS` (`:100`), and the direct-construction checks (`:131`–`:136`); a field added to only the schema is silently dropped by direct construction.
- The `LlmRequestPurposeMap` and `MessageSourceMap` augmentations at `:9`–`:23` must stay in this entry file: `purpose: 'session-title'` (`:270`) and `source: { kind: 'dsh-session-title-llm' }` (`:254`) are what keep the auxiliary request out of agent history and attributable in the log — not enforced by any local assertion.
- `throwIfAborted()` is the only cancellation mechanism (`:243`, `:282`, `:285`, `:288`) — an adapter that ignores `options.signal` still cannot complete a request whose deadline or caller abort has fired.

## Verify

```
pnpm exec vitest run packages/session/session-title-llm/tests/llm.spec.ts
pnpm run typecheck
```

The suite runs under the repo's 100%-per-file coverage gate; it covers the byte boundary, both route sources, the reasoning omission, the finish switch, deadline expiry, and late-success rejection.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The two shipped consumers
(`packages/session/session-title-first-prompt-llm/`, `packages/experimental/session-title-all-prompts-llm/`) are
sibling packages that *call* this one; they own their own prompt, length target, and acceptance branches.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/session-title-llm`
<!-- study:end -->
