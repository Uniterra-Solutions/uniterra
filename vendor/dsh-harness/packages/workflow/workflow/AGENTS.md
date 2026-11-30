# @deepseek-ai/dsh-workflow

<!-- study:begin -->
## Scope

The Service Definition half of the workflow capability seam: it publishes the `ctx.workflowEngine` service key, the `workflow/*` event declarations, the `WorkflowError` taxonomy with its `fatal` flag, and the browser-safe vocabulary (`WorkflowMeta`, `WorkflowResult`, run and agent event payloads) that consumers compile against. It executes nothing — a provider (`workflow-ptc`) implements `start()`; a consumer (`tool-workflow`) owns the model-facing tool. What callers get from *this* directory is the contract: one engine per context, a run whose `result` never rejects, observe-only events whose listeners cannot acquire cancellation authority, and a fatality predicate that decides whether a failed combinator item re-throws or resolves `null`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service `ctx.workflowEngine` (abstract class, default export) | `await ctx.plugin(EngineImpl)` then `ctx.get('workflowEngine')` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:157` |
| `WorkflowEngine.start(request)` (abstract; provider-implemented) | `ctx.workflowEngine.start({ script, meta, args?, parent, signal? })` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:168` |
| `WorkflowRun.result` / `cancel()` / `dispose()` | `const run = start(...); await run.result; await run.dispose()` | `vendor/dsh-harness/packages/workflow/workflow/src/runtime-types.ts:44` |
| `ctx.on('workflow/*', listener)` (6 events) | `ctx.on('workflow/end', (info, result) => …)` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:43` |
| `emitWorkflowEvent(name, ...args)` (protected, provider-side) | called from a provider's `start()` and progress callbacks | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:175` |
| `isFatalWorkflowError(error)` (exported fn) | `if (isFatalWorkflowError(error)) throw error` in `parallel()`/`pipeline()` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:146` |
| `new WorkflowError(message, code, options?)` (exported class) | `new WorkflowError('cap hit', 'AGENT_CAP')` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:134` |
| `WorkflowRunId(raw)` (brand factory) | `WorkflowRunId('abc')` — runtime identity | `vendor/dsh-harness/packages/workflow/workflow/src/types.ts:20` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `WorkflowError.fatal` defaults to true | the caller reading `.fatal` gets `true`, so `parallel()`/`pipeline()` re-throw the error and the script dies instead of resolving the item to `null`; `.fatal` is `false` only when the caller passes `{ fatal: false }` | `options?.fatal ?? true` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:137` | `new WorkflowError('cap hit', 'AGENT_CAP')` → `.fatal === true`, `.code === 'AGENT_CAP'`, `.name === 'WorkflowError'` | default; the `fatal: false` arm is exercised only by `vendor/dsh-harness/packages/workflow/workflow/tests/workflow.spec.ts:35` — no production caller softens a code |
| `B02` | fatality test | `true` → the combinator re-throws and the script's `stopReason` becomes `'error'`; `false` → the item resolves `null` and the script keeps running | `error instanceof WorkflowError && error.fatal` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:147` | `isFatalWorkflowError(new WorkflowError('x', 'CANCELLED')) === true` vs `isFatalWorkflowError(new Error('plain')) === false` | default is `false` for plain `Error`, strings, and cross-realm (script-VM) errors; `cross:` `workflow-ptc` is the only caller today (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:304`) |
| `B03` | event dispatch to every listener | each matching listener for that `workflow/*` name is invoked once, in hook order (`ctx.on` appends); a listener returning a value normally changes nothing for the emitter; the call returns after the synchronous pass | `for (const callback of this.ctx.events.dispatch('emit', [name, ...args])) {` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:176` | `ctx.on('workflow/log', (info, m) => seen.push(m))`, then `workflow/log` → listener records `'hello'` | default; `cross:` cordis keeps callback enumeration for this containment (`vendor/dsh-harness/vendor/cordis/src/events.ts:178`) |
| `B04` | synchronously throwing listener | that listener's exception is swallowed, the remaining listeners still run, and `emitWorkflowEvent` does not throw to the provider | `} catch (error: unknown) {` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:182` | listener 1 `throw new Error('bad listener')`, listener 2 still records `'Scan'` and `emit('workflow/phase', …)` does not throw | a warning line is the only trace (log-only); containment is per listener, not per dispatch (`vendor/dsh-harness/packages/workflow/workflow/tests/workflow.spec.ts:92`) |
| `B05` | asynchronously rejecting listener | the returned thenable's rejection is consumed by an installed handler, so no unhandled rejection escapes and peers are unaffected; the emitter does **not** await it, so the listener may still be pending when `emitWorkflowEvent` returns | `void Promise.resolve(returned).catch((error: unknown) => {` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:179` | `ctx.on('workflow/agent-start', async () => { throw new Error('async observer failed') })` plus a peer listener → peer still sees the payload after one microtask | ordering trap: a state-writing listener can finish after the provider has moved on; the declared listener result is `void`, so the thenable is out of contract (`vendor/dsh-harness/packages/workflow/workflow/tests/workflow.spec.ts:72`) |
| `B06` | unrenderable thrown value | a listener throwing a value whose `String()` coercion also throws is still contained: no propagation, later listeners run | `} catch {` | `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:197` | `throw { toString: () => { throw new Error('coercion trap') } }` → `emit('workflow/phase', …)` does not throw and the peer listener still records `'Scan'` | the visible difference from B04 is the warning text (log-only, `[unrenderable thrown value]`); the observable is that containment does not depend on the error being renderable (`vendor/dsh-harness/packages/workflow/workflow/tests/workflow.spec.ts:108`) |
| `B07` | run outcome three-way | the caller reads `result.stopReason`: `'completed'` makes `result.value` the script's JSON return (`null` for `undefined`); `'cancelled'` and `'error'` leave `value` meaningless and put the failure in `result.error`, which a consumer renders as an `isError` tool result | `export type WorkflowStopReason = 'completed' \| 'cancelled' \| 'error'` | `vendor/dsh-harness/packages/workflow/workflow/src/types.ts:63` | `{ value: { ok: true }, stopReason: 'completed', agentsStarted: 2 }` vs `{ value: null, stopReason: 'error', error: '…', agentsStarted: 0 }` | closed, engine-owned union; `cross:` `workflow-ptc` sets it at `vendor/dsh-harness/packages/workflow/workflow-ptc/src/runtime.ts:110` (completed/error) and `vendor/dsh-harness/packages/workflow/workflow-ptc/src/host.ts:277` (cancelled), so this row is the vocabulary, not the decision |
| `B08` | child-call outcome three-way | each started `agent()` call ends once with one `outcome`: `'completed'` (child settled, including a child that itself stopped non-completed → `agent()` resolves `null`), `'failed'` (child run failed or schema-missing), or `'cancelled'` (engine-synthesized on a termination path); `workflow/agent-end` is paired with `workflow/agent-start` by `seq` | `export type WorkflowAgentOutcome = 'completed' \| 'failed' \| 'cancelled'` | `vendor/dsh-harness/packages/workflow/workflow/src/types.ts:110` | `{ seq: 1, label: 'l', childId: 'c', outcome: 'completed' }`; disposing a run mid-child yields `'cancelled'` | which payloads are emitted is provider-owned (`cross:` `workflow-ptc`); a call that never receives a published run emits neither event of the pair (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:60-63`) |
| `B09` | malformed start request rejected before publication | `start()` throws a `WorkflowError` synchronously, no `WorkflowRun` is returned, no `workflow/start` fires, and no child is attributed — the model-facing consumer turns the throw into an `isError` tool result with the violation list | `if (meta === undefined) {` | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:78` | `start({ script: 'return 1', meta: { name: '', description: 'd' }, parent })` throws `meta.name must be a non-empty string` | `delegates to workflow-ptc` — decision made in the dependency; the local call sites are `WorkflowEngine.start` (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:168`) and `validateMeta(request.meta)` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:134`); the dependency also rejects an unparseable body as `SCRIPT_PARSE` (`vendor/dsh-harness/packages/workflow/workflow-ptc/src/index.ts:135`) |

Excluded, because the outcome is not observable by a caller: `renderListenerError`'s happy-path `return String(error)` (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:196`) changes only the warning text; the `WorkflowRunId` brand factory (`vendor/dsh-harness/packages/workflow/workflow/src/types.ts:20`) returns its argument unconditionally; `super(ctx, 'workflowEngine')` (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:159`) is a registration, recorded as an invariant below.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.workflowEngine.start({ script, meta, parent })"])
  P1{"if (meta === undefined) {<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:78"}
  B09["B09 malformed request: synchronous throw, no run, no events"]
  E2(["live run — await run.result"])
  P2{"stopReason = 'completed' | 'cancelled' | 'error'<br/>vendor/dsh-harness/packages/workflow/workflow/src/types.ts:63"}
  B07["B07 outcome: value only when completed; error carries the failure"]
  E3(["ctx.on('workflow/agent-end', listener)"])
  P7{"outcome = 'completed' | 'failed' | 'cancelled'<br/>vendor/dsh-harness/packages/workflow/workflow/src/types.ts:110"}
  B08["B08 one settlement payload per started agent() call"]
  E4(["provider calls emitWorkflowEvent(name, ...args)"])
  P3{"for (const callback of this.ctx.events.dispatch('emit', [name, ...args]))<br/>vendor/dsh-harness/packages/workflow/workflow/src/index.ts:176"}
  B03["B03 default: every listener runs, normal return ignored"]
  P4{"catch (error: unknown)<br/>vendor/dsh-harness/packages/workflow/workflow/src/index.ts:182"}
  B04["B04 synchronous throw contained to that listener"]
  P5{"void Promise.resolve(returned).catch((error: unknown) =><br/>vendor/dsh-harness/packages/workflow/workflow/src/index.ts:179"}
  B05["B05 rejection consumed, never awaited"]
  P6{"catch {<br/>vendor/dsh-harness/packages/workflow/workflow/src/index.ts:197"}
  B06["B06 unrenderable thrown value still contained"]
  P8{"options?.fatal ?? true<br/>vendor/dsh-harness/packages/workflow/workflow/src/index.ts:137"}
  B01["B01 fatal true by default"]
  P9{"error instanceof WorkflowError && error.fatal<br/>vendor/dsh-harness/packages/workflow/workflow/src/index.ts:147"}
  B02["B02 true re-throws; false resolves the item to null"]

  E1 --> P1
  P1 -- "yes" --> B09
  P1 -- "no" --> E2
  E2 --> P2
  P2 -- "one of the three arms" --> B07
  E2 --> E4
  E4 --> P3
  P3 -- "listener returned normally" --> B03
  P3 -- "listener threw synchronously" --> P4
  P4 -- "error renderable" --> B04
  P4 -- "String(error) throws" --> P6
  P6 --> B06
  P3 -- "listener returned a rejecting thenable" --> P5
  P5 -- "error renderable" --> B05
  P5 -- "String(error) throws" --> P6
  E3 --> P7
  P7 -- "one of the three arms" --> B08
  E4 -- "workflow/agent-end payload" --> E3
  E2 -- "a hook or stage throws; combinator catches" --> P9
  E0(["new WorkflowError(message, code)"])
  E0 --> P8
  P8 --> B01
  P9 --> B02
```

## Invariants and traps

- **One engine per context.** `super(ctx, 'workflowEngine')` (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:159`) publishes the service under a single key; the README says a second engine "fails loudly" (`vendor/dsh-harness/packages/workflow/workflow/README.md:71`), but the duplicate-service behaviour belongs to cordis, not to this file — not enforced here.
- **`result` never rejects.** The failure travels in `stopReason`/`error` (`vendor/dsh-harness/packages/workflow/workflow/src/runtime-types.ts:44`), so a caller must inspect the reason; `await run.result` inside a `try` will never take the failure arm — the provider owns that guarantee (`cross:` `workflow-ptc`).
- **Dispose on every path.** `dispose()` cancels if needed and awaits script and child cleanup; unload of the engine does not revoke live runs (`vendor/dsh-harness/packages/workflow/workflow/src/runtime-types.ts:46-48`) — not enforced here, and the README states the leak as a known limitation (`vendor/dsh-harness/packages/workflow/workflow/README.md:130`).
- **Event payloads are shared references, not clones.** `emitWorkflowEvent` spreads the same `args` objects into every listener (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:176`), so a listener that mutates `info` or the agent payload changes what later listeners see; `vendor/dsh-harness/packages/workflow/workflow/README.md:85` claims "each receives its own payload clone" — contradicted by this line, no clone exists in this package.
- **Containment depends on enumerating listeners yourself.** The loop calls `this.ctx.events.dispatch('emit', …)` (which returns bound callbacks) instead of `this.ctx.emit(...)`; replacing it with `ctx.emit` silently drops B04–B06, because cordis records enumeration as the reason per-listener containment is possible (`vendor/dsh-harness/vendor/cordis/src/events.ts:178`).
- **A returned thenable is not awaited** (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:179`): the declared listener result is `void`, so a listener that awaits inside is racing the provider's next event.
- **`workflow/end` deliberately omits `value`.** `WorkflowResultInfo` (`vendor/dsh-harness/packages/workflow/workflow/src/types.ts:124`) has `stopReason`, `error`, `agentsStarted` only, so an observer cannot hold a mutable alias of the caller's result; this is a type-level guarantee with no runtime check — a provider passing the value through would not fail here.
- **Fatality is a host-realm `instanceof`** (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:147`): an error constructed inside the script VM is never fatal, so the step from realm to host is what makes a script-thrown `WorkflowError` capable of killing the script (`cross:` `workflow-ptc`).
- **Every `WorkflowErrorCode` is declared fatal** ("Every {@link WorkflowErrorCode} is fatal", `vendor/dsh-harness/packages/workflow/workflow/src/index.ts:121-128`), and the flag defaults `true` (`vendor/dsh-harness/packages/workflow/workflow/src/index.ts:137`); `fatal: false` is an explicit opt-out with no production caller.

## Verify

```
pnpm exec vitest run packages/workflow/workflow/tests/workflow.spec.ts   # 7 tests: exports, fatal default, containment ×3, registration/disposal
pnpm run typecheck                                                        # for type-only edits: union arms, optional fields, event signatures
pnpm run build:artifacts && pnpm run build:check                          # repo rule before claiming completion
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |

`None — this directory is a leaf; no deeper unit owns an entry point.` The sibling units `vendor/dsh-harness/packages/workflow/workflow-ptc/` (the engine that implements `start()`) and `vendor/dsh-harness/packages/workflow/tool-workflow/` (the model-facing consumer) are separate units, not nested ones; this file records only the boundary rows `B07`/`B08`/`B09` and marks them `cross:`/`delegates to`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/workflow/workflow`
<!-- study:end -->
