# @deepseek-ai/dsh-tool-testkit

<!-- study:begin -->
## Scope

This package is the repository's fixture layer between a test and the production tool pipeline: a caller hands it
a definition (`defineContentToolFixture`) or one invocation (`executeToolFixture`, `executeModelToolFixture`) and
gets back a registry-ready `ToolDefinition` or a settled `ToolExecutionResult`, without running an Agent turn. It
creates no Cordis context, registers nothing, and persists nothing; the `Context`, plugin composition, mounted
executor, and teardown stay caller-owned
(`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:62`,
`vendor/dsh-harness/packages/test-support/tool-testkit/README.md:12`). What a caller can observe is therefore only
two things: the `ToolDefinition` fields the fixture synthesizes, and which prepared outcome comes back — including
the three thrown errors that replace a result.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `defineContentToolFixture()` | `ctx.tools.register(defineContentToolFixture({ name, description, parameters, execute }))` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:36` |
| exported fn `executeToolFixture()` | `await executeToolFixture(ctx, { callId, name, arguments, signal })` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:62` |
| exported fn `executeModelToolFixture()` | `await executeModelToolFixture(ctx, { callId, name, arguments, signal })` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:76` |
| subpath export `./src/*` | `import ... from '@deepseek-ai/dsh-tool-testkit/src/index.ts'` (the form this package's own spec uses) | `vendor/dsh-harness/packages/test-support/tool-testkit/package.json:21` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | content fixture contract | the returned definition always declares output `{ type: 'array', items: { type: 'json' } }` and an identity `render`, so the returned block array is both `value` and model-facing `content`; a caller-supplied `output` is a type error | `'output' \| 'execute'` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:23` | `defineContentToolFixture({ name: 'echo', description: 'Return a test message.', parameters: {}, execute: async () => [{ type: 'text', text: 'hello' }] })` | default of entry point 1; `Omit<DefineToolOptions<S, typeof CONTENT_VALUE_SCHEMA>, …>`; the output literal is written at `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:44`; type-level only (an `as` cast bypasses it) |
| `B02` | output contract violation | `isError` result with `INVALID_TOOL_OUTPUT` listing the violations; the body value never reaches the model | `if (violations.length > 0) throw new ToolOutputError(tool.name, violations)` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:548` | a fixture whose `execute` returns `{ type: 'text', text: 'hi' }` (an object, not an array) | cross: `dsh-tools` B12 owns the error; the lossless-JSON gate is one line above at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:547`; reachable from both `defineContentToolFixture` bodies and any tool `executeToolFixture` dispatches |
| `B03` | dispatched body | the registered body runs once; the returned result is post-execute-normalized and, on success, `content` is the render of the value | `prepared.kind === 'dispatch'` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:65` | `executeToolFixture(ctx, { callId: ToolCallId('fixture'), name: 'echo', arguments: { text: 'hello' }, signal })` with `echo` registered | default of entry point 2: `prepare` returns `dispatch` for every registered-and-allowed call (`vendor/dsh-harness/packages/core/tools/src/pipeline.ts:230`) |
| `B04` | pre-execute denial | no body invocation; `isError` content `Error: {reason}`, plus `error.info` when the decision carried one; the denial is a `post-result`, so `complete()` still runs post-execute listeners | `if (denial !== undefined) {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:215` | a `tools/pre-execute` listener returning `{ kind: 'deny', reason: 'read is not allowed' }` | cross: `dsh-tools` B02 (guard denials join this arm via `checkGuards`); local call site is the `: prepared` arm of `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:65` |
| `B05` | caller cancelled before dispatch | no body invocation; `isError` canonical `Error: tool call aborted before dispatch` | `if (this.callerCancelled(exec)) {` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:195` | pass an already-aborted `signal` to `executeToolFixture` | cross: `dsh-tools` B06; a `tools/pre-execute` listener returning `{ kind: 'cancel' }` produces the same result at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:211`; checked again after the waterfall at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:227` |
| `B06` | registry lookup, never executor-scoped | lookup goes through `tools.executable(name, scope, toolSet)`, so a `when`-conditional tool is invisible without a step's `toolSet` and fails as `UNKNOWN_TOOL` at dispatch | `this.source.get === undefined` | `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:72` | `executeToolFixture` on a tool registered with `when: ctx => false`, input carrying no `toolSet` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:63` constructs `new ToolExecutionPipeline(ctx)` with the default `source = {}`, so `source.reject`/`source.get` are always undefined here; cross: `dsh-tools` B09 (`vendor/dsh-harness/packages/core/tools/src/index.ts:254`) |
| `B07` | unencodable model arguments | throws `TypeError('Model tool fixture arguments must encode as JSON')` before the executor is called; no batch, no result | `if (args === undefined) throw new TypeError('Model tool fixture arguments must encode as JSON')` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:82` | `executeModelToolFixture(ctx, { ...call, arguments: undefined })` | `arguments: unknown` is required but accepts `undefined`, and `JSON.stringify` returns `undefined` for `undefined`, a function, or a symbol (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:80`); asserted at `vendor/dsh-harness/packages/test-support/tool-testkit/tests/model-call.spec.ts:31` |
| `B08` | agent forwarded or omitted | executor input carries `agent` when supplied (agent-scoped executor selection, `exec.agent` for policy) and omits the key otherwise | `...input.agent === undefined ? {} : { agent: input.agent },` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:86` | omit `agent` as `vendor/dsh-harness/packages/test-support/tool-testkit/tests/model-call.spec.ts:25` does: the mocked executor sees `input.agent === undefined` | the key is spread conditionally, never set to `undefined`; executor selection reads it at `vendor/dsh-harness/packages/core/tools/src/index.ts:376` |
| `B09` | toolSet forwarded or omitted | with a `toolSet` the step's conditional tools become executable; without it they are `UNKNOWN_TOOL` | `...input.toolSet === undefined ? {} : { toolSet: input.toolSet },` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:87` | pass the `toolSet` returned by `tools.resolve()` to exercise a `when`-conditional tool | cross: `dsh-tools` B09/B10 own admission; this row is the boundary that decides whether the fixture call participates in it |
| `B10` | no executor mounted | throws `ToolExecutorUnavailableError` instead of returning a result | `if (executor === undefined) throw new ToolExecutorUnavailableError()` | `vendor/dsh-harness/packages/core/tools/src/index.ts:365` | call `executeModelToolFixture` on a context that never ran `ctx.tools.setExecutor(...)` | cross: `dsh-tools`; local call site `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:83`; the `setExecutor` in `vendor/dsh-harness/packages/test-support/tool-testkit/tests/model-call.spec.ts:14` is what keeps this from firing |
| `B11` | executor omitted the result | throws `Error('Executor omitted the model tool fixture result')`; batch-level `additionalContexts` and `concluded` are already discarded by taking `results[0]` | `if (outcome === undefined) throw new Error('Executor omitted the model tool fixture result')` | `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:90` | a mocked executor returning `{ results: [], additionalContexts: [], concluded: false }` | asserted at `vendor/dsh-harness/packages/test-support/tool-testkit/tests/model-call.spec.ts:37`; the batch envelope is never returned, only `outcome.result` (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:91`) |

## Selection paths

```mermaid
flowchart TD
  E1(["defineContentToolFixture(options)"])
  E2(["executeToolFixture(ctx, input)"])
  E3(["executeModelToolFixture(ctx, input)"])
  PARG{"detached === undefined<br/>vendor/dsh-harness/packages/core/tools/src/pipeline.ts:155"}
  PAB{"this.callerCancelled(exec)<br/>vendor/dsh-harness/packages/core/tools/src/pipeline.ts:195"}
  PCN{"decision.kind === 'cancel'<br/>vendor/dsh-harness/packages/core/tools/src/pipeline.ts:211"}
  PD{"denial !== undefined<br/>vendor/dsh-harness/packages/core/tools/src/pipeline.ts:215"}
  P1{"prepared.kind === 'dispatch'<br/>vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:65"}
  PS{"this.source.get === undefined<br/>vendor/dsh-harness/packages/core/tools/src/pipeline.ts:72"}
  PV{"violations.length > 0<br/>vendor/dsh-harness/packages/core/tools/src/pipeline.ts:548"}
  PA{"args === undefined<br/>vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:82"}
  PX{"executor === undefined<br/>vendor/dsh-harness/packages/core/tools/src/index.ts:365"}
  PG{"input.agent === undefined<br/>vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:86"}
  PT{"input.toolSet === undefined<br/>vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:87"}
  PO{"outcome === undefined<br/>vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:90"}
  B01["B01 content array-of-json contract"]
  B02["B02 INVALID_TOOL_OUTPUT"]
  B03["B03 body dispatched"]
  B04["B04 pre-execute denial"]
  B05["B05 aborted before dispatch"]
  B06["B06 registry executable() only"]
  B07["B07 TypeError, args not JSON"]
  B08["B08 agent forwarded"]
  B09["B09 toolSet forwarded"]
  B10["B10 ToolExecutorUnavailableError"]
  B11["B11 executor omitted result"]
  E1 --> B01
  B01 --> PV
  E2 --> PARG
  PARG -- "yes: args not losslessly JSON" --> B02
  PARG -- "no" --> PAB
  PAB -- "yes" --> B05
  PAB -- "no" --> PCN
  PCN -- "yes" --> B05
  PCN -- "no" --> PD
  PD -- "yes" --> B04
  PD -- "no" --> P1
  P1 -- "yes" --> PS
  PS -- "yes: tools.executable(name, scope, toolSet)" --> B03
  PS -- "no: no ToolExecutionSource is ever passed" --> B06
  B03 --> PV
  PV -- "yes" --> B02
  E3 --> PA
  PA -- "yes" --> B07
  PA -- "no" --> PX
  PX -- "yes" --> B10
  PX -- "no" --> PG
  PG -- "no" --> B08
  PG -- "yes" --> PT
  PT -- "no" --> B09
  PT -- "yes" --> PO
  PO -- "yes" --> B11
```

## Invariants and traps

- The fixture pipeline is constructed with no `ToolExecutionSource`
  (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:63`), so executor-owned refusal
  (`source.reject`) and lookup override (`source.get`) can never fire here — the default parameter is
  `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:66`. A test that needs PTC-style refusal or a substituted
  lookup must go through the real executor.
- `complete()` runs on every path, including preparations that never dispatched
  (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:66` →
  `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:343`), so a post-execute listener can still rewrite or
  block the content of a denial or an abort.
- `executeModelToolFixture` returns `results[0].result` only
  (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:91`): the batch envelope —
  `additionalContexts`, `concluded` — is dropped, and so is any result past index 0. A caller asserting turn
  conclusion cannot use this helper.
- Root Session logging is never forwarded: the batch input carries no `log` field
  (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:83`–`:88`), and `log === undefined` makes the
  batch skip every start/result record (`vendor/dsh-harness/packages/core/tools/src/batch.ts:244`). Both helpers are
  therefore unusable for asserting the recorded conversation — not enforced, only absent.
- `ContentValue`/`JsonFields` is a compile-time expansion and `render` is an unchecked cast
  (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:13`,
  `vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:45`); the only runtime gate on the fixture's
  value is the output schema at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:548`.
- The fixture's `execute` is detached before being called
  (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:40`), so an options object whose `execute` uses
  `this` gets `undefined` — the same convention `defineTool` follows at
  `vendor/dsh-harness/packages/core/tools/src/schema.ts:560`.
- The helper never disposes or replaces what it builds: `new ToolExecutionPipeline(ctx)` per call
  (`vendor/dsh-harness/packages/test-support/tool-testkit/src/index.ts:63`) keeps its maps on the pipeline instance,
  so two calls in one test cannot leak a `post-result` outcome or a deferred context into each other.

## Verify

Requires the workspace's installed `node_modules`; this vendored snapshot is read-only, so do not install or build.

```
cd vendor/dsh-harness && pnpm vitest run packages/test-support/tool-testkit/tests/model-call.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

`vendor/dsh-harness/packages/test-support/tool-testkit/tests/model-call.spec.ts` covers the encode-throw (`:31`), the
omitted-result throw (`:37`), and the agent-less pass-through (`:20`) — the three rows a code change here most
easily breaks.

## Nested package roots

None — this directory is a leaf; `src/index.ts` is the whole surface and no deeper unit owns an entry point. The
pipeline and registry it delegates to live in another workspace member,
`vendor/dsh-harness/packages/core/tools` (see `vendor/dsh-harness/packages/core/tools/AGENTS.md`), not in a
subdirectory here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/test-support/tool-testkit`
<!-- study:end -->
