# tool-executor-ptc

<!-- study:begin -->
## Scope

When a scope mounts this plugin, the model gets exactly one callable tool — `run_code` — plus a generated SDK prompt section declaring every visible tool in the loaded runtime's language. A program's nested tool calls are scheduled under the native concurrency contract (parallel-safe calls overlap up to `maxParallelSubCalls`, exclusive calls form barriers), each is recorded as session events while only the curated outer result enters model history, and a per-run call allowance derived from the program's timeout aborts runaway programs. A host can reset one Agent's retained environment out of band.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | `- name: '@deepseek-ai/dsh-tool-executor-ptc'` in `cordis.yml`; keys `maxSubCallsPerMinute`, `maxParallelSubCalls` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:112` |
| Executor selection | `ctx.tools.setExecutor(new PtcExecutor(ctx, config))` — nearest scoped executor wins, one per scope | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:113` |
| `PtcExecutor.describe(tools)` | model tool list: one schema, `run_code`; `knownNames: [RUN_CODE_NAME]` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:47` |
| `PtcExecutor.execute(batch)` | a `ToolBatchInput` of `run_code` calls through `executeToolBatch` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:60` |
| `run_code` model tool | `run_code({ code, description, timeoutMs?, sandbox_permissions?, justification? })` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:300` |
| Prompt section `tools:ptc-only` | fixed text: `run_code` is the only directly callable tool | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:36` |
| Prompt section `tools:sdk` | per-request render of the caller-visible tool set | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:37` |
| Waterfall `tools/ptc-dispatch-log` | `ctx.waterfall(scopeTarget(tools, …), 'tools/ptc-dispatch-log', dispatch, …)` may replace the logged content | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:290` |
| `PtcExecutor.reset(agent)` | host-only `executor.reset(agent)`; not a model tool or SDK binding | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:73` |
| Session events `tool/ptc-dispatch-start`, `tool/ptc-dispatch` | append-only record of each nested call, paired by `subCallId` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:587` |
| Exported pure renderers | `jsonSchemaToTs(schema, indent)`, `renderToolsSdk(schemas, format)`, `jsonSchemaToPy(schema)`, `renderToolsSdkPy(schemas)` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ts-types.ts:241` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | direct call to a non-`run_code` tool | the call fails as `UNKNOWN_TOOL` naming only `run_code` as callable; nothing reaches the tool body or its policy | `!nested && name !== RUN_CODE_NAME` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:41` | model calls `bash` natively while PTC is the selected executor | default outcome of every direct call, because `describe` announces only `run_code` (`index.ts:48`) |
| `B02` | nested call dispatched through the registry | a program's `await tools.<name>(args)` runs the tool body of that name under the shared pipeline and returns its canonical JSON value | `name === RUN_CODE_NAME ? this.requirePtcTransport() : tools.executable(name, scope, toolSet)` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:40` | `await tools.read({ path: 'a.ts' })` inside a program | default; `run_code` is outside registered capabilities, so no program binds it (`ptc.ts:662`) |
| `B03` | runtime language without an SDK renderer | schema/SDK emission throws `no SDK renderer registered for runtime language …`; the tool is unusable until the runtime reports a known language | `!Object.hasOwn(RUN_CODE_FLAVORS, runtime.language)` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:86` | a `ptcRuntime` reporting `language: 'ruby'` | default is the throw-free arm; a missing runtime throws first (`ptc.ts:83`); cross: `dsh-ptc-runtime` owns `language` |
| `B04` | `timeoutMs` control hidden | the emitted `parameters` schema has no `timeoutMs`; a call that passes it anyway fails with `timeoutMs is not available for this PTC runtime` | `...runtime.timeout === undefined ? {} : {` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:113` | runtime without a timeout override | schema is rebuilt per projection by the getter at `ptc.ts:766`; the reject is `ptc.ts:351` |
| `B05` | sandbox escalation controls hidden | `sandbox_permissions` and `justification` are absent from the schema; passing both fails with `sandbox_permissions is not available for this PTC runtime` | `...runtime.sandboxMode === undefined ? {} : {` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:117` | runtime whose `sandboxMode` is `undefined` (no confinement) | reject at `ptc.ts:360`; adjacent to B06 by config key |
| `B06` | approved escalation | `approveEscalation` returns the wider mode, the program runs under it for this execution only, and the resolved spec omits `stateOwner` (`ptc.ts:687`) so the program starts in a temporary environment | `args.sandbox_permissions !== undefined && args.justification !== undefined` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:359` | `run_code({ …, sandbox_permissions: 'danger-full-access', justification: '…' })` | standing Session modes are unaffected; retained variables are not reachable in that run |
| `B07` | subcall allowance exhausted | the next binding call throws `ToolCallLimitExceededError`, aborts the run, and the model gets `CODE_RUN_FAILED` with the limit text plus captured logs | `n > maxSubCalls` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:513` | a program looping `await tools.read(…)` past `floor(timeoutMs/60000 × 1024)` attempts | count includes failed and queued calls; budget at `ptc.ts:698`, `maxSubCallsPerMinute` default `1024` (`config.ts:14`) |
| `B08` | parallel vs exclusive scheduling | parallel-safe subcalls overlap up to `maxParallelSubCalls`; an exclusive call waits for the pool to empty, runs alone, and holds its barrier through commit | `mode === 'exclusive' ? inFlight.size === 0 : inFlight.size < maxParallel` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:463` | two `tools.read` calls under `Promise.all` overlap; a mutating call between them waits | `maxParallelSubCalls` default `10` (`config.ts:15`); `1` makes every subcall serial |
| `B09` | program completed | the model gets `{ logs, result?, sandbox? }` rendered as `logs`, then the result text, then optional sandbox lines | absence of `result.error` (`ptc.ts:709`) | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:725` | `run_code({ code: 'return 1', description: '…' })` | default path; output renderer at `ptc.ts:336-341` |
| `B10` | program failed | the call fails with `CODE_RUN_FAILED`, text `code run failed (<kind>): <message>` plus captured output and sandbox summary | `result.error` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:709` | program throws `Error('boom')` | composed at `ptc.ts:723`; executed tool effects remain |
| `B11` | caller canceled the turn | the call fails as `AbortError` / `ABORTED` with `tool call aborted` (retained runtimes append their diagnostic), not `CODE_RUN_FAILED` | `result.error.kind === 'abort' && exec.signal.aborted && limitError === undefined` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:712` | user aborts while a program is running | ordering: a limit abort wins over the cancel arm, keeping `CODE_RUN_FAILED` |
| `B12` | image result deferred | each successful image-bearing subcall result is queued as a `ptc-mode` user message delivered after the run, never as part of the program value | `!result.isError && result.content.some(block => block.type === 'image')` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:612` | program calls a screenshot tool and ignores the value | applied at commit ordering (`ptc.ts:618`); text results are never deferred |
| `B13` | host reset of a non-retaining runtime | `reset(agent)` rejects with `CodeResetFailedError` / `CODE_RESET_FAILED` and admission is unchanged; a successful reset aborts active programs, releases the environment, queues the state-loss notice, and later programs wait for it | `!runtime.retainsState` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:75` | host calls `reset(agent)` on a runtime whose `retainsState` is `false` | waiting path `ptc-calls.ts:59-62`; a failed release blocks programs until a retry succeeds (`ptc-calls.ts:110`) |
| `B14` | SDK text rendered in the runtime's language | the `tools:sdk` section is either the `declare const tools` TypeScript block or the `TypedDict` + `Protocol` Python block — different instruction prose, different call syntax | `SDK_RENDERERS[runtime.language]` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:53` | same tool set, `language: 'python'` → `from typing import …` block | cross: `dsh-ptc-runtime` owns `language`; the program syntax also selects a flavor at `ptc.ts:131` |
| `B15` | Python object not expressible as a class-syntax `TypedDict` | the whole object renders `dict[str, Any]`: every field name, requiredness and type disappears from the SDK, leaving only a permissive dict | `!entries.every(([name]) => isBareIdentifier(name) && !RESERVED.has(name) && !(name.startsWith('__') && !name.endsWith('__')))` | `vendor/dsh-harness/packages/core/tool-executor-ptc/src/py-types.ts:669` | a tool parameter property named `class` or `__token` | `jsonSchemaToPy` always takes this arm for objects: it passes `className === ''` (`py-types.ts:729`) |

Not inventoried, because the caller cannot tell them apart or they belong to the callee: the `unknown`/`Any` fallbacks for malformed schemas (`ts-types.ts:246`, `py-types.ts:703`) are pure type-text selection after a validation throw; the TS open-object extension (`ts-types.ts:170`) only adds `& Record<string, JsonValue>` and loses nothing; per-schema description escaping (`ts-types.ts:38`, `py-types.ts:243`) and the Python `list[` nesting cap (`py-types.ts:637`) only keep emitted text parseable; the `tools/ptc-dispatch-log` failure fallback (`ptc.ts:293`) is a contained listener error logged at warn level; the unowned-run bypass (`ptc.ts:734`) and the agent gate on dispatch events (`ptc.ts:548`) are observable only to hosts that pass no `agent`.

## Selection paths

```mermaid
flowchart TD
  E1(["caller: PtcExecutor.execute(batch) / model run_code(args)"])
  D1{"!nested && name !== RUN_CODE_NAME<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:41"}
  D2{"name === RUN_CODE_NAME ? this.requirePtcTransport() : tools.executable(name, scope, toolSet)<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:40"}
  D3{"!Object.hasOwn(RUN_CODE_FLAVORS, runtime.language)<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:86"}
  D4{"...runtime.timeout === undefined ? {} : {<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:113"}
  D5{"...runtime.sandboxMode === undefined ? {} : {<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:117"}
  D6{"args.sandbox_permissions !== undefined && args.justification !== undefined<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:359"}
  D7{"n > maxSubCalls<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:513"}
  D8{"mode === 'exclusive' ? inFlight.size === 0 : inFlight.size < maxParallel<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:463"}
  IMG{"!result.isError && result.content.some(block => block.type === 'image')<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:612"}
  D9{"result.error<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:709"}
  D10{"result.error.kind === 'abort' && exec.signal.aborted && limitError === undefined<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/ptc.ts:712"}
  B01["B01 direct call rejected as UNKNOWN_TOOL"]
  B02["B02 nested tool through the registry"]
  B03["B03 no SDK renderer for language"]
  B04["B04 timeoutMs absent from schema"]
  B05["B05 escalation controls absent from schema"]
  B06["B06 escalated mode, no stateOwner"]
  B07["B07 allowance exhausted, run aborted"]
  B08["B08 exclusive barrier / pool full, wait"]
  B12["B12 image result deferred to next step"]
  B09["B09 completed: logs + result + sandbox"]
  B10["B10 CODE_RUN_FAILED with logs"]
  B11["B11 AbortError / ABORTED"]
  E1 --> D1
  D1 -- "yes" --> B01
  D1 -- "no" --> D2
  D2 -- "other nested name" --> B02
  D2 -- "run_code" --> D3
  D3 -- "yes" --> B03
  D3 -- "supported" --> D4
  D4 -- "undefined" --> B04
  D4 -- "declared" --> D5
  D5 -- "undefined" --> B05
  D5 -- "declared" --> D6
  D6 -- "yes" --> B06
  D6 -- "no" --> D7
  D7 -- "yes" --> B07
  D7 -- "no" --> D8
  D8 -- "no capacity" --> B08
  D8 -- "capacity" --> IMG
  IMG -- "yes" --> B12
  IMG -- "no" --> D9
  D9 -- "no error" --> B09
  D9 -- "error" --> D10
  D10 -- "caller canceled" --> B11
  D10 -- "other failure" --> B10
```

```mermaid
flowchart TD
  E2(["caller: executor.reset(agent)"])
  E3(["executor.describe() / tools:sdk render"])
  DR{"!runtime.retainsState<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:75"}
  DL{"SDK_RENDERERS[runtime.language]<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:53"}
  DP{"!entries.every(([name]) => isBareIdentifier(name) && !RESERVED.has(name) && !(name.startsWith('__') && !name.endsWith('__')))<br/>vendor/dsh-harness/packages/core/tool-executor-ptc/src/py-types.ts:669"}
  B13["B13 CODE_RESET_FAILED, admission unchanged"]
  OK["reset aborts calls, releases env, queues notice"]
  B14["B14 SDK text in the runtime's language"]
  B15["B15 object degrades to dict[str, Any]"]
  E2 --> DR
  DR -- "yes" --> B13
  DR -- "no" --> OK
  E3 --> DL
  DL -- "python" --> DP
  DL -- "typescript" --> B14
  DP -- "yes" --> B15
  DP -- "no" --> B14
```

## Invariants and traps

- The dispatched argument value and the logged one are two independent snapshots (`ptc.ts:151-156`, logged at `ptc.ts:568`), so a tool mutating its own arguments cannot desync the `tool/ptc-dispatch` record from what it received; the normalization rejects non-lossless JSON before queuing (`ptc.ts:148`).
- A subcall's value reaches the program *before* the log append: `settle` resolves at `ptc.ts:544` and the append is tracked side work drained inside the open turn at `ptc.ts:498`. Making the append synchronous would let a slow spill backend delay the program.
- `runController.abort('run_code settled')` then `drainDispatches()` run in the `finally` at `ptc.ts:705-706`: queued-unstarted calls are abandoned without a start event, and started ones settle before the turn closes.
- `maxSubCalls` is assigned at `ptc.ts:698` just before `runtime.run` at `ptc.ts:700`; the comparison `n > maxSubCalls` (`ptc.ts:513`) is meaningless before that assignment — the ordering is load-bearing, not enforced.
- The `description` and `parameters` properties are getters re-reading the runtime on every projection (`ptc.ts:751-773`), while argument validation still keys off the static spec at `ptc.ts:309-317`: the model's schema and the validator can describe different controls by design, and only `code`/`description` are validated for presence.
- Bindings live in a null-prototype object built with `defineProperty` (`ptc.ts:657-664`), so a registered tool named `__proto__` is an ordinary own key; a plain-object assignment would silently drop it.
- The two SDK renderers must stay byte-deterministic: both sort by name (`ts-types.ts:314`, `py-types.ts:763`) and the output is prompt text, so a nondeterministic order defeats KV-cache reuse across assemblies.
- Python emission is held to grammatical validity, not just readability: a method docstring must be the body's first statement (`py-types.ts:783-787`), a comment-only protocol body needs `pass` (`py-types.ts:810`), and the bare-identifier test adds NFKC stability on top of `XID_Start` (`py-types.ts:99`).
- Escalation and state retention are mutually exclusive by construction (`ptc.ts:687`): any approved one-time escalation omits `stateOwner`, so an escalated program cannot see retained variables. Refactoring that ternary into "always pass the agent" would leak a temporary grant into a retained environment.
- A `/sandbox/mode` session event aborts every in-flight program of that Session whose admitted mode differs (`ptc-calls.ts:34`) — but only calls admitted through `PtcCalls.run`, which is skipped when the call has no agent and the runtime neither confines nor retains state (`ptc.ts:734`).
- `run_code` is deliberately absent from `tools.schemas` (`ptc.ts:662`), so a program can never bind or re-enter the transport; `requirePtcRuntime` keeps it available to the pipeline without registering it (`index.ts:88-92`).

## Verify

```
pnpm vitest run packages/core/tool-executor-ptc/tests/ptc-calls.spec.ts
pnpm vitest run packages/core/tool-executor-ptc/tests
pnpm run typecheck
pnpm run demo:ptc -- "Count TODO markers across packages"
```

The last command needs `DEEPSEEK_API_KEY` and is the only real-composition path; the schema/SDK assertions live in `tests/ts-types.spec.ts` and `tests/py-types.spec.ts`, the scheduling and failure paths in `tests/ptc.spec.ts`.

## Nested package roots

None — this directory is a leaf; `src/` is flat, and `tests/` and `locale/` own no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/core/tool-executor-ptc`
<!-- study:end -->
