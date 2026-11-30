# subagent-dsh-sdk

<!-- study:begin -->
## Scope

One `SubagentProvider` named `dsh-sdk` that runs every delegated task as a *complete* DeepSeek Harness runtime in its own subprocess, driven over stdio JSON-RPC by `@deepseek-ai/dsh-sdk-client`. The caller gets a `SubagentRun` whose `result` resolves with the child's last non-empty assistant message (or the accumulated partial text), one shared stop reason, and a fixed-safe diagnostic — or a rejected `start` carrying only provider/stage/category facts after the process is reaped. Route selection (`provider`/`model`/`reasoningEffort`/`maxTokens`) is the only start feature that crosses the process boundary; preset, structured output, and depth are rejected by the seam rather than accepted and ignored. Everything else — composition, session persistence, tools, recursion budget — belongs to the child runtime.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Loader plugin mount (`apply`) | cordis.yml entry `name: '@deepseek-ai/dsh-subagent-dsh-sdk'` with `config` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:169` |
| Provider start | `ctx.subagents.start({ provider: 'dsh-sdk', prompt, cwd, agentOptions, signal })` (via `dsh-tool-subagent`) | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:134` |
| Exported run driver | `startSdkRun(request, spec)` from another backend or a test | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:231` |
| Exported outcome mapper | `sdkChildOutcome(reason)` → `{ stopReason, diagnostic? }` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:145` |
| Exported failure wrapper | `sdkConfigurationFailure(cause)` → fixed-safe `Error` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:125` |
| Test seam | `internals.createHarness(options)` (package-local fakes only) | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:116` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | launch path check | plugin mount rejects with a `TypeError` naming the field; no provider is registered | `if (statSync(path).isFile()) return path` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:92` | `patches: ['./missing-child-patch.yml']` | called per patch (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:181`) then for `dshBin` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:182`); a directory or unreadable path takes the same throw at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:96` |
| `B02` | `dshBin` omitted | child spawns through the SDK client's own same-version dsh; nothing is stat'ed at load | `...resolved.dshBin === undefined ? {} : { dshBin: resolveConfiguredFile('dshBin', resolved.dshBin) }` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:182` | config with no `dshBin` (the shipped default) | default path; the same spread repeats at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:238` |
| `B03` | relative `dshHome` | mount rejects; nested runtimes would otherwise share an ambient home | `if (!isAbsolute(resolved.dshHome)) throw new TypeError('subagent-dsh-sdk dshHome must be an absolute path')` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:178` | `dshHome: './personal-home'` | |
| `B04` | timing / `maxTokens` bounds | mount rejects on zero, negative or NaN bounds; unset fields take 1000 / 6000 / 3000 ms | `assertPositiveFinite('subagent-dsh-sdk', 'shutdownTimeoutMs', resolved.shutdownTimeoutMs)` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:172` | `shutdownTimeoutMs: 0`, `disposeGraceMs: Number.NaN` | same assertion for `disposeEofGraceMs` and `disposeGraceMs` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:173-174`); defaults at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:80-82`; `maxTokens` guard at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:175` |
| `B05` | route-only capability gate | provider resolves on `ctx.subagents` under `providerName`; a start request needing `agentPreset`, `outputSchema` or a depth cap is rejected by the service before `start` | `agentOptions: true,` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:102` | `providerName: 'sdk-hmr'` | registration at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:184`; the three `false` flags come from `NO_START_CAPABILITIES` (`vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:56`); `inheritsParentContext = false` at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:128` |
| `B06` | pre-aborted request | `start()` throws before resolving the cwd or spawning; no child process, no registry side effect | `if (request.signal.aborted) {` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:135` | abort the caller's signal, then call `start` | repeated for direct callers of `startSdkRun` at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:232` |
| `B07` | unusable child cwd | rejects with `Subagent failure (provider: DSH SDK; stage: initialize; category: configuration)`; nothing is spawned | `if (!isAbsolute(cwd)) {` | `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:105` | a relative `cwd`, or a directory deleted after resolution | local call is `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:140`; second arm `if (!isEnterableDirectory(cwd)) {` at `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:108`; wrapped by `sdkConfigurationFailure` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:125`), so the path survives only on `cause` |
| `B08` | route precedence | child `initialize` carries the request's provider/model/maxTokens where present, else the instance defaults `deepseek-official` / `deepseek-v4-flash` / no cap | `requested?.provider ?? config.provider` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:112` | `agentOptions: { provider: 'x', model: 'y' }` over a config of `deepseek-official` | default is the config value (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:76-77`); `maxTokens` at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:110` and `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:115` |
| `B09` | reasoning effort absent | no `reasoningEffort` on the handshake, so the child model resolves its own default; a supplied effort is sent verbatim | `...requested?.reasoningEffort === undefined ? {} : { reasoningEffort: requested.reasoningEffort }` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:114` | `agentOptions: {}` | deliberately unlike provider/model: no `reasoningEffort` key exists in `Config` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:70`) |
| `B10` | own-session notifications only | only `session.event` for the freshly minted child session folds into the answer and the terminal reason; any other notification is dropped | `notification.method === 'session.event' && notification.params.sessionId === childSessionId` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:301` | a child that also emits notifications for another session id | `childSessionId` minted at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:296`; fold loop at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:306-308`; a dropped `turn/end` leaves `lastEnd` undefined and lands on `B13` |
| `B11` | normal terminal | `stopReason: 'completed'`, or `'max-tokens'` when the child hit its ceiling; no diagnostic | `case 'completed':` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:149` | child `turn/end` with `{ kind: 'completed' }` | `case 'max-tokens':` at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:151` passes through unchanged |
| `B12` | child declined | `stopReason: 'refusal'`, no diagnostic, so the tool layer marks the result an error | `case 'blocked':` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:160` | child `turn/end` with `{ kind: 'blocked' }` | |
| `B13` | failure terminals | `stopReason: 'error'` plus a fixed-safe diagnostic naming stage `session-run` and category `child-error` | `case 'error':` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:162` | child `turn/end` with `{ kind: 'error' }` | `case 'interrupted':` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:167`) gives a bare `error`; `case undefined:` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:169`) gives `missing-terminal`; `default:` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:174`) gives `child-unknown` for a future variant |
| `B14` | cancellation | run result resolves `stopReason: 'aborted'` with the output folded so far; the promise never rejects | `if (flags.cancelled) return { output: collectOutput(), stopReason: 'aborted' }` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:344` | dispose the activation while a child turn is running | a child-side `disposed` cause keeps `aborted` and adds a `child-disposed` diagnostic (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:154`); `settleRunResult` also returns aborted when a rejection races cancel (`vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:151`) |
| `B15` | startup reporting | `start` rejects after reaping: fixed-safe facts for a failure, a plain aborted error for a cancellation | `if (error !== cancelledStartup) {` | `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:281` | child process dies before the handshake | `if (!(error instanceof AggregateError) \|\| error.errors.length < 2)` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:202`) pairs initialize+shutdown only when both failed; a failed rollback on cancellation escalates at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:291` |

## Selection paths

```mermaid
flowchart TD
  M1(["mount: cordis.yml '@deepseek-ai/dsh-subagent-dsh-sdk'"])
  P4{"assertPositiveFinite('subagent-dsh-sdk', 'shutdownTimeoutMs', resolved.shutdownTimeoutMs)<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:172"}
  P3["if (!isAbsolute(resolved.dshHome)) throw new TypeError('subagent-dsh-sdk dshHome must be an absolute path')<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:178"]
  P0{"if (statSync(path).isFile()) return path<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:92"}
  P1["...resolved.dshBin === undefined ? {} : { dshBin: resolveConfiguredFile('dshBin', resolved.dshBin) }<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:182"]
  P5{"agentOptions: true,<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:102"}
  B04["B04 timing / maxTokens bounds"]
  B03["B03 relative dshHome"]
  B01["B01 launch file must exist"]
  B02["B02 dshBin omitted (default)"]
  B05["B05 registered, route-only capabilities"]
  M1 --> P4
  P4 -- "non-positive or NaN" --> B04
  P4 -- "positive finite" --> P3
  P3 -- "not absolute" --> B03
  P3 -- "absolute" --> P0
  P0 -- "missing or not a file" --> B01
  P0 -- "isFile" --> P1
  P1 -- "undefined" --> B02
  P1 -- "path given" --> P5
  P5 -- "true" --> B05
```

```mermaid
flowchart TD
  R0(["start: ctx.subagents.start({ provider: 'dsh-sdk' })"])
  P6["if (request.signal.aborted) {<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:135"]
  P7["if (!isAbsolute(cwd)) {<br/>vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:105"]
  P8{"requested?.provider ?? config.provider<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:112"}
  P9["...requested?.reasoningEffort === undefined ? {} : { reasoningEffort: requested.reasoningEffort }<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:114"]
  H1(["await harness.start()<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:237"])
  P10["if (error !== cancelledStartup) {<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:281"]
  P11{"notification.method === 'session.event' && notification.params.sessionId === childSessionId<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:301"}
  P12["if (flags.cancelled) return { output: collectOutput(), stopReason: 'aborted' }<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:344"]
  P13{"switch (reason?.kind)<br/>vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:148"}
  B06["B06 pre-aborted request throws"]
  B07["B07 unusable cwd, safe configuration failure"]
  B08["B08 request route over instance default"]
  B09["B09 reasoningEffort only when requested"]
  B15["B15 startup failure rejects with safe facts"]
  B10["B10 only own-session events fold"]
  B14["B14 cancellation settles aborted"]
  B11["B11 completed / max-tokens"]
  B12["B12 blocked becomes refusal"]
  B13["B13 error / undefined / unknown"]
  R0 --> P6
  P6 -- "aborted" --> B06
  P6 -- "not aborted" --> P7
  P7 -- "throws" --> B07
  P7 -- "enterable" --> P8
  P8 -- "request field present" --> B08
  P8 -- "undefined, config default" --> B08
  P8 --> P9
  P9 -- "undefined, absent" --> B09
  P9 -- "defined, sent" --> B09
  P9 --> H1
  H1 -- "fulfilled" --> P11
  H1 -- "rejected" --> P10
  P10 -- "error is cancelledStartup" --> B15
  P10 -- "error is not cancelledStartup" --> B15
  P11 -- "matches" --> B10
  P11 -- "no match, dropped" --> B10
  P11 --> P12
  P12 -- "cancelled" --> B14
  P12 -- "not cancelled" --> P13
  P13 -- "case 'completed'" --> B11
  P13 -- "case 'max-tokens'" --> B11
  P13 -- "case 'blocked'" --> B12
  P13 -- "case 'error', undefined, default" --> B13
```

## Invariants and traps

- **Scrub, then overlay.** `env: { ...scrubbedParentEnv(), ...spec.env }` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:243`) means explicit `config.env` wins while ambient credentials and `DSH_*` names never reach the child. The SDK client spawns the process, not `ctx.subprocess`, so this backend must apply the scrub itself (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:6-8`); dropping it silently forwards the parent's keys — enforced at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:243`.
- **Two directories, two meanings.** `processCwd: spec.cwd` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:242`) is where the child *process* starts; `cwd: spec.originCwd ?? spec.cwd` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:247`) is the workspace recorded on SDK-created child sessions. Swapping them moves the child's files without changing its recorded origin, which is exactly the parent-origin guarantee stated at `vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:7-8`.
- **`result` never rejects after publication.** `settleRunResult` (`vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:151`) flattens a post-publication failure into `stopReason: 'error'` and reports it through the `onError` sink (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:159-163`). A caller that `catch`es instead of reading `stopReason` sees a successful run for a failed child.
- **Output selection is independent of the stop reason.** `fold.collect() ?? []` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:311`) is applied on the cancelled, failed and completed paths alike (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:299`), so partial text survives cancellation and error — the reason is in `stopReason`, not in the presence of output.
- **Diagnostics are fixed-safe.** `failureDiagnostic` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:99`) emits only `provider: DSH SDK`, `stage`, and `category`; SDK messages, stderr tails, paths and task content never enter the model-visible text. `reportFailure` (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:192`) contains a throwing sink so a logger cannot replace the child failure.
- **`internals.createHarness` is the only fake-runtime seam** (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:116`). It is a module-level object, not a config field: production always constructs `new DeepSeekHarness(options)`, so there is no deployment knob here.
- **Abort wiring has one owner per phase.** The listener is registered once (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:264`), removed by `settleRunResult`'s `finally` (`vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:176`), and dispose is idempotent through a memoized teardown (`vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:205-215`). Adding a second `removeEventListener` elsewhere is safe only because of that memoization.
- **The child runtime must implement `session/wait`** (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/run.ts:335`) — not enforced, no load-time probe; a runtime without it surfaces as a `session-run` failure after the child is published.
- **Named exports only, no default export** (`vendor/dsh-harness/packages/subagent/subagent-dsh-sdk/src/index.ts:30-31`): a default export would make the Loader drop `name`/`inject`/`Config`/`apply` metadata.

## Verify

```sh
# from vendor/dsh-harness/
pnpm vitest run packages/subagent/subagent-dsh-sdk/tests/subagent-dsh-sdk.spec.ts
pnpm vitest run --config vitest.e2e.config.ts packages/subagent/subagent-dsh-sdk/tests/loader-composition.e2e.ts packages/subagent/subagent-dsh-sdk/tests/nested-delegation.e2e.ts
```

Both `*.e2e.ts` files mock the child LLM and are keyless; the unit spec covers every row above except the two loader-composition paths.

## Nested package roots

None — this directory is a leaf; `src/run.ts` is a module of this package, not a package root. The seam it plugs into (`vendor/dsh-harness/packages/subagent/subagent/`) and the SDK client it drives (`vendor/dsh-harness/packages/sdk/client/`) own their own maps.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/subagent/subagent-dsh-sdk`
<!-- study:end -->
