# tool-executor-native

<!-- study:begin -->
## Scope

This directory is the deployment's default tool executor: mount the plugin and the mounting scope dispatches every
model tool call natively — each visible tool's function is invoked directly, with parallel-safe groups overlapping
and exclusive calls running alone, results returned in model order. The 35-line file owns the choice (which executor
a scope uses), the model-facing schema projection, and the concurrency callback it hands to the shared batch
scheduler. Everything a caller observes after dispatch — policy, tool bodies, argument parsing, abort settlement,
session logging — is owned by `packages/core/tools`, which this unit calls and not reimplements.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | add `name: '@deepseek-ai/dsh-tool-executor-native'` to a `cordis.patch.yml` composition (or `ctx.plugin(NativeToolExecutor)`) | `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:33` |
| Model tool description | `ctx.tools` renders its tool section → `executor.describe(this.definitions(scope, toolSet))` (`packages/core/tools/src/index.ts:115`) | `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:15` |
| Tool batch execution | agent step → `ctx.tools.execute(batch)` → selected executor's `execute(input)` | `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:19` |
| Direct construction with a limit callback | `new NativeToolExecutor(ctx, () => n)` | `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:11` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | native executor installed | after mount, this scope's tool dispatch is owned by `NativeToolExecutor`; every subsequent batch settles through `executeToolBatch` | no predicate — `apply` runs unconditionally once mounted (default path) | `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:34` | `name: '@deepseek-ai/dsh-tool-executor-native'` row in `packages/bundle/base/cordis.patch.yml:520` | default; the disposer is a Cordis effect, so unmounting makes the scope's selection unavailable |
| `B02` | mount gated on `tools` | with no tool registry in the scope the plugin never applies: no executor is registered and `ctx.tools.setExecutor` is never called | `export const inject = ['tools']` | `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:27` | mounting the plugin in a scope that omits `@deepseek-ai/dsh-tools` | cross: the Cordis loader resolves `inject`; this file only declares it |
| `B03` | duplicate mount rejected | mounting a second executor in the same scope throws `Only one tool executor may be registered in each scope` and the mount fails visibly | `if (existing?.executor !== undefined) throw new Error('Only one tool executor may be registered in each scope')` | `vendor/dsh-harness/packages/core/tools/src/index.ts:328` | composing this plugin beside `@deepseek-ai/dsh-tool-executor-ptc` in one preset scope | cross: `packages/core/tools` owns the guard; this plugin is the contributor. "Mount beside" never replaces |
| `B04` | schema projection, no copy | `describe` returns one `{name, description, parameters}` per visible definition; `parameters` is the definition's own object, so mutating the definition later is visible in the already-returned schema | `detachParameters ? snapshotJsonValue(parameters) : parameters` with `detachParameters=false` from `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:16` | `vendor/dsh-harness/packages/core/tools/src/schema.ts:643` | `describe([bash])`, then `bash.parameters.properties.x = …` changes the previously returned schema | default of `describe`; delegates to `packages/core/tools`. `knownNames` on the result is added by the registry (`packages/core/tools/src/index.ts:116`), not here |
| `B05` | deferred-loading marker | the projected schema gains `deferLoading: true`, the flag the request layer reads to defer that definition | `...deferLoading === true ? { deferLoading } : {}` | `vendor/dsh-harness/packages/core/tools/src/schema.ts:645` | a definition created with `deferLoading: true`, projected through `describe` | model-visible; absent for every ordinary tool |
| `B06` | default concurrency 10 | when the batch omits the override, at most 10 tool bodies of one parallel group run at once; a callback returning `1` serializes that group | `= () => 10` + read `maxParallelToolCalls ?? maxParallel()` (`vendor/dsh-harness/packages/core/tools/src/batch.ts:83`) | `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:11` | plugin mount (no callback) executing 25 parallel-safe calls → 10 bodies in flight | default; the callback is sampled once per group, so changes apply only to groups not yet started |
| `B07` | explicit batch override | a batch carrying `maxParallelToolCalls` uses that number instead of the executor's callback | `maxParallelToolCalls ?? maxParallel()` | `vendor/dsh-harness/packages/core/tools/src/batch.ts:83` | `execute({ calls, maxParallelToolCalls: 1, … })` runs serially although the default is 10 | wins over `B06`; cross: the agent loop sets it per step |
| `B08` | invalid override rejected | `execute` rejects `RangeError('maxParallelToolCalls must be a positive integer')` before parsing or dispatch: no tool body runs and no `tool/call` session event is written | `if (maxParallelToolCalls !== undefined && (!Number.isInteger(maxParallelToolCalls) \|\| maxParallelToolCalls < 1))` | `vendor/dsh-harness/packages/core/tools/src/batch.ts:56` | `maxParallelToolCalls: 0`, `-1`, `1.5`, or `NaN` | delegates to `packages/core/tools`; the only rejection this unit can produce before dispatch |
| `B09` | exclusive barrier | the call runs alone; later calls in the batch wait for it, and every result still commits in model order | `mode === 'parallel' ? planned.slice(next) : [first]` (mode from `pipeline.executionMode`) | `vendor/dsh-harness/packages/core/tools/src/batch.ts:81` | a shell tool with no `isConcurrencySafe`, or one whose classifier throws (`if (!tool?.isConcurrencySafe) return { kind: 'exclusive' }`, `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:108`) | fail-closed default: unknown, hidden, undeclared and throwing classifiers are all exclusive |
| `B10` | parallel pool | calls classified parallel start concurrently up to the limit while policy checks and result commits stay model-ordered | `concurrencySafe === true ? { kind: 'parallel' } : { kind: 'exclusive' }` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:111` | a read-only tool whose `isConcurrencySafe` returns `true` for these arguments | only exact `true` qualifies; the bound is applied at `vendor/dsh-harness/packages/core/tools/src/batch.ts:187` |
| `B11` | abort resolves, not rejects | started bodies are drained and every unstarted call gets an error result, so `execute` resolves with a full ordered batch and the turn keeps a valid log | `if (outcome.aborted) {` | `vendor/dsh-harness/packages/core/tools/src/batch.ts:87` | abort the batch signal with 3 of 5 calls unstarted → 5 results, 3 carrying `ABORTED_BEFORE_DISPATCH` | synthetic text `Error: tool call aborted before dispatch` (`vendor/dsh-harness/packages/core/tools/src/batch.ts:273`); a tool that ignores its signal still runs to completion |
| `B12` | concluded turn reported | `ToolBatchResult.concluded` is `true` when any committed result sets `concludesTurn`, which is what tells the loop the turn is over | `result(concluded = this.results.some(({ result }) => result.concludesTurn === true)): ToolBatchResult {` | `vendor/dsh-harness/packages/core/tools/src/batch.ts:282` | a `done`-style tool returning `concludesTurn: true` inside a 3-call batch → `concluded: true` | caller-visible field on the returned batch, not a side effect |
| `B13` | internal failure rejects | `execute` rejects `ToolBatchExecutionError` carrying the results committed so far instead of returning them; the owning step must record recovery results before closing | `} catch (error: unknown) {` | `vendor/dsh-harness/packages/core/tools/src/batch.ts:93` | the invocation pipeline throws while preparing a call after two results committed | contrast `B11`: abort resolves, this rejects. Delegates to `packages/core/tools` |

Excluded, because nothing the caller can observe differs: the lossless-JSON guard at `vendor/dsh-harness/packages/core/tools/src/schema.ts:644` (`if (detached === undefined)`) cannot fire through `describe`, which passes `detachParameters=false`, so the guard only protects the snapshot path used by other callers; and this file's `new ToolExecutionPipeline(ctx)` construction has no arm.

## Selection paths

```mermaid
flowchart TD
  E1(["mount plugin `@deepseek-ai/dsh-tool-executor-native`"])
  P1{"`export const inject = ['tools']`<br/>vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:27"}
  P2{"`if (existing?.executor !== undefined) throw new Error('Only one tool executor may be registered in each scope')`<br/>vendor/dsh-harness/packages/core/tools/src/index.ts:328"}
  E1 --> P1
  P1 -- "tools service present" --> P2
  P1 -- "tools service absent" --> B02["B02 mount gated on tools"]
  P2 -- "scope has no executor" --> B01["B01 native executor installed"]
  P2 -- "scope already has one" --> B03["B03 duplicate mount rejected"]

  E2(["`ctx.tools` renders tool section -> `executor.describe(definitions)`"])
  P3{"`detachParameters ? snapshotJsonValue(parameters) : parameters`<br/>vendor/dsh-harness/packages/core/tools/src/schema.ts:643"}
  P4{"`...deferLoading === true ? { deferLoading } : {}`<br/>vendor/dsh-harness/packages/core/tools/src/schema.ts:645"}
  E2 --> P3
  P3 -- "detachParameters=false" --> P4
  P4 -- "false" --> B04["B04 schema projection, no copy"]
  P4 -- "true" --> B05["B05 deferred-loading marker"]

  E3(["`ctx.tools.execute(batch)` -> `NativeToolExecutor.execute`"])
  P5{"`if (maxParallelToolCalls !== undefined && (!Number.isInteger(maxParallelToolCalls) || maxParallelToolCalls < 1))`<br/>vendor/dsh-harness/packages/core/tools/src/batch.ts:56"}
  P6{"`maxParallelToolCalls ?? maxParallel()`<br/>vendor/dsh-harness/packages/core/tools/src/batch.ts:83"}
  P7{"`mode === 'parallel' ? planned.slice(next) : [first]`<br/>vendor/dsh-harness/packages/core/tools/src/batch.ts:81"}
  E3 --> P5
  P5 -- "override invalid" --> B08["B08 invalid override rejected"]
  P5 -- "override valid or absent" --> P6
  P6 -- "override present" --> B07["B07 explicit batch override"]
  P6 -- "undefined -> callback default" --> B06["B06 default concurrency 10"]
  P6 -. "limit consumed per group" .-> P7
  P7 -- "exclusive" --> B09["B09 exclusive barrier"]
  P7 -- "parallel" --> B10["B10 parallel pool"]
  P7 -. "pipeline throws" .-> B13["B13 internal failure rejects"]
  B09 --> A1{"`if (outcome.aborted)`<br/>vendor/dsh-harness/packages/core/tools/src/batch.ts:87"}
  B10 --> A1
  A1 -- "yes" --> B11["B11 abort resolves, not rejects"]
  A1 -- "no" --> C1{"`results.some(({ result }) => result.concludesTurn === true)`<br/>vendor/dsh-harness/packages/core/tools/src/batch.ts:282"}
  B11 --> C1
  C1 -- "true" --> B12["B12 concluded turn reported"]
  C1 -- "false" --> OK(["batch returned; turn continues"])
```

## Invariants and traps

- One executor per scope, never a silent replacement: the second contributor throws (`vendor/dsh-harness/packages/core/tools/src/index.ts:328`). "Mount it beside the tool registry" in the README means beside `dsh-tools`, not beside another executor.
- Unloading this plugin makes the selection unavailable — `record.executor = undefined` (`vendor/dsh-harness/packages/core/tools/src/index.ts:347`) and selection throws `ToolExecutorUnavailableError` (`vendor/dsh-harness/packages/core/tools/src/index.ts:365`) — so there is no fallback to a parent or default executor. A scope whose executor unloads fails loudly, by design.
- `describe` hardcodes `detachParameters=false` (`vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:16`): the projected `parameters` is the live definition object. Do not mutate a definition's parameters after its schema has been handed to the model, and do not cache a `describe` result across a definition mutation.
- `maxParallel` is a callback, sampled once per group (`vendor/dsh-harness/packages/core/tools/src/batch.ts:83`), not a value captured at construction — changing what the callback returns affects only groups that have not started yet.
- This package never validates the limit; `RangeError` comes from `packages/core/tools` (`vendor/dsh-harness/packages/core/tools/src/batch.ts:56`). A direct constructor caller may still pass a bad callback, which is then used unvalidated.
- Abort resolves (`vendor/dsh-harness/packages/core/tools/src/batch.ts:87`); internal failure rejects (`vendor/dsh-harness/packages/core/tools/src/batch.ts:93`). A caller that only awaits the promise cannot tell these apart without inspecting `isError` per result or catching the batch error — the loop is written for exactly this split.
- Result order is the model's call order even when bodies overlap (`vendor/dsh-harness/packages/core/tools/src/batch.ts:5` states “model-ordered”; the settlement commits in model order). Nothing in this package enforces it — not enforced here.
- Parallel safety is fail-closed: only an exact `true` from `isConcurrencySafe` gets overlap, and a throwing classifier is exclusive (`vendor/dsh-harness/packages/core/tools/src/pipeline.ts:111`, catch arm at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:113`). A definition that declares concurrency safety for arguments it later writes through is a real race, not a scheduling bug.

## Verify

```
pnpm vitest run packages/core/tools/tests/activation.spec.ts
pnpm vitest run packages/core/tools/tests/scoped.spec.ts packages/core/tools/tests/tools.spec.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The batch scheduler, invocation pipeline and
schema projector it delegates to are a sibling member, `vendor/dsh-harness/packages/core/tools`, which owns `B03`, `B04`,
`B05` and `B07`–`B13` in detail.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/core/tool-executor-native`
<!-- study:end -->
