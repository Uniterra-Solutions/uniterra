# subagent-oar

<!-- study:begin -->
## Scope

One plugin instance registers exactly one shared-subagent provider — by default named `oar` — that delegates a single text task to a native agent CLI (Codex, Claude Code, or another OAR default-registry runtime) launched through the embedded `@botiverse/oar` library, and never to a DSH subprocess. The caller supplies the task text, the resolved child `cwd`, and an `AbortSignal`; it gets back a `SubagentRun` whose `result` resolves once with root assistant text and a `stopReason` (`completed`, `aborted`, `error`), plus `dispose()` that tears the native session down. No DSH child Session is created: no transcript, no follow-up, no resume, no structured output, no progress stream. Native model, tools, permissions, authentication, and transcripts belong to the selected runtime; only its root assistant text is forwarded. Deployment chooses the runtime registry id, an optional native model/effort, launch arguments (including native permission settings), an environment overlay, and an optional per-turn deadline.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | `cordis.yml` entry naming `@deepseek-ai/dsh-experimental-subagent-oar` (config: `runtime` required), or `ctx.plugin(plugin, config)` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:57` |
| Subagent provider `start` | a `ctx.subagents` request routed to the provider registered under `providerName` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:82` |
| Exported `startOarRun` | direct import of `startOarRun(request, spec)` from the package's `src/run.ts` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:243` |
| Exported `textTask` | direct import of `textTask(prompt)`; also the first step of every `start` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:82` |
| Exported `oarEnvironment` | direct import of `oarEnvironment(extra)`; also called at every installation probe and session open | `vendor/dsh-harness/packages/experimental/subagent-oar/src/environment.ts:10` |
| `SubagentRun.result` and `dispose()` | `await run.result`; `await run.dispose()`; `teardown` runs native disposition | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:200` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unregistered runtime id | plugin activation throws from the OAR registry lookup; nothing is registered, so `ctx.subagents.getProvider(...)` stays undefined and no native process exists | `const runtime = defaultRuntimes.require(config.runtime)` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:58` | `config: { runtime: 'gemini' }` (not in OAR 0.67.0's default registry) | fail-loud by design: README says an unknown id fails when the provider loads; registry is pinned (`vendor/dsh-harness/packages/experimental/subagent-oar/package.json:57`) |
| `B02` | default provider name | the provider is registered under `oar`, so that exact name is the one the consuming tool must map to | `config.providerName ?? DEFAULT_PROVIDER_NAME` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:60` | `{ runtime: 'codex' }` → `ctx.subagents.getProvider('oar')` is defined (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:127`) | default; `DEFAULT_PROVIDER_NAME = 'oar'` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:22`); one provider per instance, so two runtimes need two plugin rows |
| `B03` | deadline outside the timer range | activation throws `subagent-oar: timeoutMs must be no greater than 2147483647`; no provider is registered | `timeoutMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:63` | `{ runtime: 'codex', timeoutMs: 2 ** 31 }` (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:122`) | `assertPositiveFinite` rejects `0`, negatives and `NaN` first (`vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:62`); limit `2_147_483_647` (`vendor/dsh-harness/packages/util/timeout/src/index.ts:25`) |
| `B04` | no provider deadline | the turn is bounded only by the parent's cancellation; a runtime that waits forever is not interrupted by this provider | `spec.timeoutMs === undefined` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:186` | `{ runtime: 'codex' }` with no `timeoutMs`, delegated task that never returns | default; the timer only starts after the native session opens, so native startup is never covered by `timeoutMs` |
| `B05` | task text rejected | `start` rejects with `subagent-oar: the one-shot task must contain only text blocks` before any installation probe or native process | `block.type !== 'text'` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:88` | prompt `[{ type: 'reasoning', text: 'private' }]` (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:143`) | also `prompt.length === 0` with the same message (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:83`), and `texts.every(text => text.trim().length === 0)` throws `must not be empty` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:93`); blocks are joined with `''` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:96`) |
| `B06` | request already cancelled | `start` rejects with `OAR subagent failure (stage: startup; category: cancelled).` and the installation probe is never called | `isAborted(request.signal)` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:248` | `AbortController` aborted before `startOarRun` (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:293`) | the same check re-runs after each await (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:259`, `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:277`, `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:282`, `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:296`) |
| `B07` | runtime cannot be used | `start` rejects with `OAR subagent failure (stage: installation; category: unsupported).`; no session is opened | `installation === undefined \|\| installation.kind === 'unsupported'` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:260` | a runtime object with no `installation` probe (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:242`) | the probe is optional-chained (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:253`); probe exceptions are a separate `stage: installation; category: unknown` failure at `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:255` |
| `B08` | runtime not installed | `start` rejects with `OAR subagent failure (stage: installation; category: not-found).` and the advice `Install and authenticate the selected runtime before retrying.` | `installation.kind === 'not_found'` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:263` | Codex CLI absent from the host `PATH` (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:232`) | the provider installs and authenticates nothing; the deployment owns native setup |
| `B09` | cancellation wins over a startup failure | the rejection is `category: cancelled`, not `stage: startup; category: unknown`; the native `session()` error is discarded | `if (isAborted(request.signal)) throw cancellationFailure()` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:277` | abort while `runtime.session(...)` is rejecting (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:436`) | precedence rule: a session that opens after the abort is disposed before the same rejection (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:282`), so no native process leaks |
| `B10` | turn outcome | `result` resolves once: `stopReason: 'completed'`, `'aborted'`, or `'error'` with a `diagnostic` naming only stage and category; the collected answer accompanies every arm | `switch (outcome.kind)` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:119` | runtime turn completes normally (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:187`) | an unknown outcome kind is `assertNever` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:131`); `result` never rejects after publication |
| `B11` | prompt rejected by the runtime | `result` resolves `stopReason: 'error'` with `OAR subagent failure (stage: turn; category: <RejectionCode>)`; native rejection text is not forwarded | `admitted.kind === 'rejected'` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:190` | runtime rejects the prompt, e.g. an unauthenticated native account (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:458`) | category is the OAR `RejectionCode`, not a message string |
| `B12` | answer selection | the parent receives the last non-empty message-id text when the runtime supplies message ids, otherwise the concatenated root text; an empty answer is `output: []` | `if (text.length > 0) answer = text` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:150` | deltas `progress`, `final `, `answer`, `` → `final answer` (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:390`) | default path when no `messageId` is supplied: streaming concatenation; an empty answer still resolves `completed` (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:225`) |
| `B13` | interrupt mapping | cancellation settles `stopReason: 'aborted'`; a deadline settles `stopReason: 'error'` plus the timeout diagnostic `OAR subagent exceeded its execution timeout. Increase timeoutMs or use a smaller task.`; the first reason wins | `reason === 'cancelled'` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:167` | parent aborts a running task (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:302`) | the guard `phase !== 'running'` makes later reasons no-ops (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:163`); both arms request native abort and disposal but do not wait for them (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:172`) |
| `B14` | ambient environment scrub | the child sees an overlay in which every variable `scrubbedParentEnv()` dropped is `null` (removed), proxy corrections are forwarded, and explicit `env` entries win over both | `if (!Object.hasOwn(scrubbed, key)) overlay[key] = null` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/environment.ts:14` | ambient `OAR_FIXTURE_API_TOKEN` (a scrubbed credential) removed while `env: { DSH_OAR_KEEP_ME: 'supplied' }` reaches the child (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:150`) | default with no `env`: only removals and corrections; explicit `null` keeps a variable removed and `...extra` is last (`vendor/dsh-harness/packages/experimental/subagent-oar/src/environment.ts:19`); rebuilt on every probe and session open, never cached |
| `B15` | native disposal fails | `run.dispose()` rejects with `OAR subagent failure (stage: dispose; ...)`, `onError` is invoked, and the already-settled `result` keeps its output | `catch (error: unknown)` | `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:111` | runtime `dispose()` throws after a completed turn (`vendor/dsh-harness/packages/experimental/subagent-oar/tests/subagent-oar.spec.ts:371`) | disposal is memoized at `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:154`, so abort plus teardown still disposes once; the failure is reported before it is rethrown |

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml entry naming @deepseek-ai/dsh-experimental-subagent-oar<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:57"])
  P1{"defaultRuntimes.require(config.runtime)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:58"}
  B01["B01 unregistered runtime id"]
  P2{"config.providerName ?? DEFAULT_PROVIDER_NAME<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:60"}
  B02["B02 provider registered as 'oar'"]
  P3{"timeoutMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:63"}
  B03["B03 activation rejects"]
  R(["ctx.subagents.registerProvider(provider)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:84"])
  E2(["oarEnvironment(spec.env) at every probe and session open<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:253"])
  P4a{"!Object.hasOwn(scrubbed, key)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/environment.ts:14"}
  P4b{"process.env[key] !== value<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/environment.ts:17"}
  B14["B14 ambient credential removed / correction forwarded"]
  E1 --> P1
  E1 --> P2
  E1 --> P3
  P1 -- "id absent" --> B01
  P1 -- "id registered" --> R
  P2 -- "unset" --> B02
  P2 -- "explicit name" --> R
  P3 -- "over range" --> B03
  P3 -- "absent or in range" --> R
  E2 --> P4a
  P4a -- "dropped" --> B14
  P4a -- "kept" --> P4b
  P4b -- "corrected" --> B14
  R --> S(["provider.start(request)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:82"])
```

```mermaid
flowchart TD
  S(["provider.start(request)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:82"])
  P5{"block.type !== 'text'<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:88"}
  B05["B05 task text rejected"]
  P6{"isAborted(request.signal)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:248"}
  B06["B06 request already cancelled"]
  P7{"installation === undefined || installation.kind === 'unsupported'<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:260"}
  B07["B07 runtime cannot be used"]
  P8{"installation.kind === 'not_found'<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:263"}
  B08["B08 runtime not installed"]
  P9{"isAborted(request.signal) in the startup catch<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:277"}
  B09["B09 cancellation wins over startup failure"]
  P11{"admitted.kind === 'rejected'<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:190"}
  B11["B11 prompt rejected by the runtime"]
  P10{"switch (outcome.kind)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:119"}
  B10["B10 turn outcome: completed / aborted / error"]
  P12{"spec.timeoutMs === undefined<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:186"}
  B04["B04 no provider deadline"]
  P13{"reason === 'cancelled'<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:167"}
  B13["B13 interrupt maps to aborted / timeout error"]
  E3(["SubagentRun.result settles<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:200"])
  P16{"text.length > 0<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:150"}
  B12["B12 last non-empty message, else concatenated text"]
  E4(["await SubagentRun.dispose()<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:229"])
  P17{"catch (error: unknown)<br/>vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:111"}
  B15["B15 native disposal fails"]
  S --> P5
  P5 -- "non-text or empty" --> B05
  P5 -- "all text" --> P6
  P6 -- "aborted" --> B06
  P6 -- "live" --> P7
  P7 -- "unsupported / no probe" --> B07
  P7 -- "installed snapshot" --> P8
  P8 -- "not_found" --> B08
  P8 -- "available" --> P9
  P9 -- "aborted while opening" --> B09
  P9 -- "opened" --> P11
  P11 -- "rejected" --> B11
  P11 -- "admitted" --> P10
  P10 -- "terminal outcome" --> B10
  S --> P12
  P12 -- "undefined" --> B04
  P12 -- "setTimeout installed" --> P13
  P13 -- "abort or deadline" --> B13
  E3 --> P16
  P16 -- "message ids" --> B12
  E4 --> P17
  P17 -- "dispose throws" --> B15
```

## Invariants and traps

- The provider advertises no start capabilities and no parent-context inheritance — `capabilities: NO_START_CAPABILITIES` and `inheritsParentContext: false` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:80`) — so the service rejects any request needing `agentOptions`, `agentPreset`, `outputSchema`, or `maxDepth` before `start` runs; native agents get the task text only. Cross: the rejection lives in `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:56`.
- `result` is flattened by `settleRunResult` and never rejects after publication (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:200`); only `dispose()` may reject (`B15`). A caller that awaits `result` and never disposes leaks the native process.
- Cancellation is re-checked after every await on the startup path (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:248`, `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:259`, `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:277`, `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:282`, `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:296`). Dropping the post-open check at line 282 leaks a native session on every cancelled startup.
- `timeoutMs` excludes native session startup: the timer is created only after `publishRun` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:186`), and OAR offers no cancellation while a session opens. A hung runtime during startup can only be stopped by process-level cleanup.
- Disposal is memoized once per run (`disposal ??= disposeSession(session, spec)` at `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:154`); abort, request cancel, and `teardown` all converge on it, so a native `dispose()` runs exactly once even when cancellation and teardown race.
- Prompt blocks are concatenated with `''`, not separated (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:96`). An innocent-looking `join(' ')` changes the native prompt for every multi-block task.
- Only events matching session, empty agent path, and `text_delta` are collected (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:178`); reasoning and tool traffic are deliberately not forwarded, and the cursor starts at `afterSeq: -1` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:183`).
- `oarEnvironment` reads `process.env` and `scrubbedParentEnv()` on every call rather than caching (`vendor/dsh-harness/packages/experimental/subagent-oar/src/environment.ts:11`); a deployment-time mutation of the host environment is visible to the next delegation.
- Failures never carry native text into the parent-visible diagnostic: `OarFailure` composes stage, category, and fixed advice (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:64`); the native cause is retained on `cause` and handed only to `onError`, which the plugin wires to `ctx.logger.warn` (`vendor/dsh-harness/packages/experimental/subagent-oar/src/index.ts:75`).
- Each `start` calls `session.prompt(prompt, { inputId })` with a fresh UUID (`vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:188`); there is no idempotency key, so a retried delegation is a new native session — not enforced.
- Run ids are branded (`brandString<SessionId>(randomUUID())` at `vendor/dsh-harness/packages/experimental/subagent-oar/src/run.ts:224`) but do not correspond to a DSH Session; a consumer must not resolve them through the session store — not enforced.

## Verify

```sh
pnpm vitest run packages/experimental/subagent-oar/tests/subagent-oar.spec.ts
pnpm run test:e2e -- packages/experimental/subagent-oar/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/fixtures/` holds a loader driver and environment driver, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/subagent-oar`
<!-- study:end -->
