# @deepseek-ai/dsh-tools

<!-- study:begin -->
## Scope

This package is the harness's tool registry and invocation policy: a plugin-owned tool becomes callable for one
model step, and every model call is filtered, dispatched, normalized, and materialized into the result the model
sees next. Callers get four things from it: `tools.register()`/`tools.restrict()`/`tools.setExecutor()` decide
*which* capabilities a given agent scope can see, `tools.resolve()` freezes that set for one step, the executor
(contributed by another package, selected here) runs a batch through `ToolExecutionPipeline`, and the pipeline
turns policy decisions, cancellation, output-schema violations, and post-execute blocks into the canonical
`isError`/`value`/`content` result plus the `tools/result` notification. It owns no tool implementation and no
transport.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported method `register()` | `ctx.tools.register(defineTool({...}), { when })` | `vendor/dsh-harness/packages/core/tools/src/index.ts:128` |
| exported method `restrict()` | `agent.ctx.tools.restrict({ deny: ['bash'] })` | `vendor/dsh-harness/packages/core/tools/src/index.ts:162` |
| exported method `resolve()` (step admission) | `await tools.resolve({ agent, modelSelection, signal })` | `vendor/dsh-harness/packages/core/tools/src/index.ts:264` |
| exported method `execute()` → executor → `executeToolBatch` | `await tools.execute({ calls, signal, agent, toolSet, log })` | `vendor/dsh-harness/packages/core/tools/src/index.ts:375` |
| exported fn `defineTool()` | `defineTool({ name, description, parameters, output, execute })` | `vendor/dsh-harness/packages/core/tools/src/schema.ts:555` |
| emitted events `tools/pre-execute`, `tools/execute`, `tools/post-execute`, `tools/result`, `tools/change` | `ctx.on('tools/pre-execute', (exec, next) => ...)` | `vendor/dsh-harness/packages/core/tools/src/events.ts:18` |

Synchronous validation throws for `register()`, `restrict()`, and `setExecutor()` are enumerated under
*Invariants and traps* rather than as branch rows: they fail at call time, before any model step.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | call succeeds | body runs once; `content` comes from `output.render`, `value` is the schema-validated body value | `() => Promise.resolve<PreToolDecision>({ kind: 'allow' }),` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:202` | `tools.execute({ calls, signal })` with no `tools/pre-execute` listener | default of the dispatch path |
| `B02` | pre-execute deny | `isError` content `Error: {reason}`, `error.info` when the decision carried one | `if (denial !== undefined) {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:215` | a permission wrapper returns `{ kind: 'deny', reason: 'read is not allowed' }` | guard denials enter the same arm via `checkGuards` (`src/index.ts:393`) |
| `B03` | pre-execute cancel | canonical `Error: tool call aborted before dispatch` (`ABORTED_BEFORE_DISPATCH`); no policy text | `if (decision.kind === 'cancel') {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:211` | a listener returns `{ kind: 'cancel' }` on a cancelled turn | model sees an abort, not a refusal |
| `B04` | `ask` without an approval seam | denial `... requires approval (not yet supported)` with `info` `{name:'ApprovalError', code:'APPROVAL_UNAVAILABLE'}` | `if (approval === undefined) {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:445` | approval-requiring `bash` in a composition with no `@deepseek-ai/dsh-user-approval` | `allowed-once` → allow (`:466`); `rejected` → `APPROVAL_REJECTED` (`:468`); `cancelled` → `APPROVAL_CANCELLED` and the `approvalCancelled` flag converts to abort-before-dispatch (`:472`, `:208`); `unavailable` → `APPROVAL_UNAVAILABLE` (`:476`); an agent-less call degrades at `:451` |
| `B05` | executor refusal | final error result emitted before `tools/pre-execute`, guards, and approval ever run | `if (rejected) {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:166` | the PTC executor's `source.reject` denies a model-direct native call | cross: `ToolExecutionSource.reject` (`src/pipeline.ts:24`); an already-aborted caller wins over the refusal (`:168`) |
| `B06` | cancellation before the body | `ABORTED_BEFORE_DISPATCH` error result; the body is never invoked | `if (this.callerCancelled(exec)) {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:195` | the caller aborts the batch while `prepare()` awaits policy | also at `:227` and inside dispatch (`:271`) |
| `B07` | cancellation after the body started | successful outcome replaced by `Error: tool call aborted` (`ABORTED`); body-deferred contexts are kept | `this.callerCancelled(exec) && !resultWithDeferredContexts.isError` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:325` | caller aborts during a slow `bash`; the body drains and its result becomes aborted | a tool-owned error keeps its own code (`:326` condition is `!isError`) |
| `B08` | unknown or invisible tool | `isError` `unknown tool "x"`, code `UNKNOWN_TOOL` | `if (!tool) throw new ToolNotFoundError(exec.name)` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:278` | the model asks for `nope`, never registered | reachable at dispatch time even when visible at prepare time |
| `B09` | conditional tool outside a step | the same `UNKNOWN_TOOL` failure: a `when`-guarded registration is not executable without a step's `toolSet` | `return view.registrations.get(name)?.when === undefined ? view.visible.get(name) : undefined` | `vendor/dsh-harness/packages/core/tools/src/index.ts:254` | `tools.executable('bash')` called from a session hook with no `toolSet` | default for calls outside a model step |
| `B10` | step admission | only unconditional or condition-true tools appear in the step's schemas and execute; a throwing condition fails preparation with `TOOL_ACTIVATION_FAILED` | `enabled = registration?.when === undefined \|\| await registration.when(context)` | `vendor/dsh-harness/packages/core/tools/src/index.ts:273` | `when: ctx => ctx.modelSelection.model === 'x'` returns false → the tool is absent from that request | default of `resolve()`; admitted set closes on `dispose()` (`src/index.ts:281`) |
| `B11` | parallel group | sibling bodies overlap, while results and contexts still commit in model order | `return concurrencySafe === true ? { kind: 'parallel' } : { kind: 'exclusive' }` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:111` | two `read` calls declaring `isConcurrencySafe: () => true` | only exact `true` opts in; a throw is exclusive (`:112`), and `defineTool` maps invalid args to `false` (`src/schema.ts:628`) |
| `B12` | output contract violation | `isError` `INVALID_TOOL_OUTPUT` listing every violation; the body value never reaches the model | `if (violations.length > 0) throw new ToolOutputError(tool.name, violations)` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:548` | `output.schema` requires `ok`, body returns `{}` | a failing `render`/`presentationMeta` reuses the same error class (`:618`) |
| `B13` | post-execute block | `isError` whose content is the listener's `feedback`; context deferred by the body is discarded | `if (decision.kind === 'block') {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:500` | a lint policy blocks a successful `edit` and returns corrective feedback | a block may only carry context the decision itself supplied (`:506`) |
| `B14` | register accepted | definition is visible to the next assembly in that scope and `tools/change` is emitted | `layer => layer.tools.insert(name, { definition, when: options.when }),` | `vendor/dsh-harness/packages/core/tools/src/index.ts:150` | a plugin registers a tool from an unscoped `ctx` | default of `register()`; throw paths at `src/index.ts:131`, `:136`, `:138`, `:145` |
| `B15` | invalid model arguments | `defineTool`'s `execute` throws `ToolArgsError` (`INVALID_ARGS`) → failed result; presenters instead fall back to the generic card | `if (violations.length > 0) throw new ToolArgsError(violations)` | `vendor/dsh-harness/packages/core/tools/src/schema.ts:600` | model sends `{ path: 42 }` for a string parameter | soft path for presenters at `src/schema.ts:616` and `:622` (replay of old logged args) |

## Selection paths

```mermaid
flowchart TD
  E1(["tools.execute(input) — src/index.ts:375"])
  P11{"concurrencySafe === true<br/>src/pipeline.ts:111"}
  P0{"rejected<br/>src/pipeline.ts:166"}
  P12{"this.callerCancelled(exec)<br/>src/pipeline.ts:195"}
  P1{"kind: 'allow'<br/>src/pipeline.ts:202"}
  PD{"denial !== undefined<br/>src/pipeline.ts:215"}
  PC{"decision.kind === 'cancel'<br/>src/pipeline.ts:211"}
  P4{"approval === undefined<br/>src/pipeline.ts:445"}
  P8{"!tool<br/>src/pipeline.ts:278"}
  P9{"violations.length > 0<br/>src/pipeline.ts:548"}
  P13{"decision.kind === 'block'<br/>src/pipeline.ts:500"}
  P14{"this.callerCancelled(exec) && !resultWithDeferredContexts.isError<br/>src/pipeline.ts:325"}
  B11["B11 parallel group"]
  B05["B05 executor refusal"]
  B06["B06 cancelled before body"]
  B02["B02 deny"]
  B03["B03 cancel"]
  B04["B04 ask, no approval seam"]
  B08["B08 unknown tool"]
  B12["B12 output violation"]
  B13["B13 post-execute block"]
  B07["B07 cancelled after body"]
  B01["B01 call succeeds"]
  E1 --> P11
  P11 -- "exactly true" --> B11
  P11 -- "else" --> P0
  P0 -- "yes" --> B05
  P0 -- "no" --> P12
  P12 -- "yes" --> B06
  P12 -- "no" --> P1
  P1 -- "deny" --> PD
  PD -- "yes" --> B02
  P1 -- "cancel" --> PC
  PC -- "yes" --> B03
  P1 -- "ask" --> P4
  P4 -- "yes" --> B04
  P1 -- "allow" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "yes" --> B12
  P9 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P14
  P14 -- "yes" --> B07
  P14 -- "no" --> B01
```

```mermaid
flowchart TD
  E2(["tools.resolve(context) — src/index.ts:264"])
  E3(["tools.register(definition, options) — src/index.ts:128"])
  E4(["tools.executable(name, scope, toolSet) — src/index.ts:253"])
  E5(["defineTool(options) — src/schema.ts:555"])
  P10{"registration?.when === undefined<br/>src/index.ts:273"}
  P14{"options.when<br/>src/index.ts:150"}
  P9{"view.registrations.get(name)?.when === undefined<br/>src/index.ts:254"}
  P15{"violations.length > 0<br/>src/schema.ts:600"}
  B10["B10 step admission"]
  B14["B14 register accepted"]
  B09["B09 conditional tool outside a step"]
  B15["B15 invalid model arguments"]
  OK1(["definition returned"])
  OK2(["userExecute runs with validated args"])
  E2 --> P10
  P10 -- "unconditional or true" --> B10
  E3 --> P14
  P14 -- "no throw: inserted" --> B14
  E4 --> P9
  P9 -- "conditional, no step" --> B09
  P9 -- "no" --> OK1
  E5 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> OK2
```

## Invariants and traps

- Arguments cross one lossless-JSON snapshot and are deep-frozen **before** any `tools/pre-execute` listener sees
  them; unserializable arguments produce a final TypeError result with policy never running — enforced at
  `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:154`–`:158`.
- Policy runs in model order while dispatch may overlap; results commit only across contiguous slots, so a
  blocking call cannot let a later result publish first — enforced at
  `vendor/dsh-harness/packages/core/tools/src/batch.ts:139`–`:150`.
- A started body is never abandoned on cancellation: the pool drains, then synthetic results are recorded for
  every skipped call so replay stays valid — `vendor/dsh-harness/packages/core/tools/src/batch.ts:219`–`:223`
  and `:228`.
- `exec` is frozen before observers run and `tools/result` listener failures are only logged; no listener can
  change the committed result — `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:410` and `:412`.
- `finalizeContent` runs for every normalized outcome, including pipeline failures that bypass post-execute;
  `projectContent` does **not** — `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:390` vs `:355`.
  A definition that needs the last word on `content` must use `finalizeContent`.
- Context deferred by the tool body survives an accepted/late-cancelled result but is discarded when post-execute
  blocks; only the blocking decision's own contexts survive — `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:500`–`:507`.
- One executor per scope; unloading it sets `record.executor = undefined` instead of removing the record, so a
  call can never fall through to a different executor — `vendor/dsh-harness/packages/core/tools/src/index.ts:328`
  and `:347`.
- `run_code` is reserved even where no PTC preset is mounted, so a name free today cannot collide tomorrow —
  `vendor/dsh-harness/packages/core/tools/src/index.ts:145`.
- `restrict()` throws before changing anything: unscoped context
  (`vendor/dsh-harness/packages/core/tools/src/index.ts:164`), empty filter (`:169`), reserved transport name
  (`:176`), unknown global name (`:181`). Restrictions intersect and never hide scope-local registrations.
- `setExecutor`'s error when a second executor is registered in one scope is a throw, not a replacement —
  `vendor/dsh-harness/packages/core/tools/src/index.ts:328`. Executor-owned prompt sections render only while
  that exact executor is the scope's selection (`:338`).
- Tool `timeoutMs` is never model-visible: `schemas()` projects only name/description/parameters/deferLoading —
  `vendor/dsh-harness/packages/core/tools/src/schema.ts:641`; the deadline is enforced by a `tools/execute`
  wrapper in another package (`vendor/dsh-harness/packages/core/tools/src/contracts.ts:65`).
- Not enforced: nothing prevents a `tools/execute` wrapper from replacing `exec.signal` with a signal it never
  restores; the pipeline re-fuses the caller signal before the body
  (`vendor/dsh-harness/packages/core/tools/src/pipeline.ts:268`), which bounds the damage but not the wrapper.

## Verify

Requires the workspace's installed `node_modules` and, per the root `test` script, the built native addon
(`vendor/dsh-harness/package.json:61`). Do not run builds for a read-only snapshot.

```
cd vendor/dsh-harness && pnpm vitest run packages/core/tools/tests/schema.spec.ts packages/core/tools/tests/json-schema.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/core/tools/tests/tools.spec.ts packages/core/tools/tests/scoped.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/core/tools/tests/execution-mode.spec.ts packages/core/tools/tests/activation.spec.ts
```

`tests/exports.built.e2e.ts` asserts the published `lib/` shape and is therefore the most expensive, not the
cheapest, gate.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The executors it dispatches to
(`@deepseek-ai/dsh-tool-executor-native`, `@deepseek-ai/dsh-tool-call-timeout-policy`) and the `tools/execute`
wrappers are separate workspace packages, not subdirectories of this unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/core/tools`
<!-- study:end -->
