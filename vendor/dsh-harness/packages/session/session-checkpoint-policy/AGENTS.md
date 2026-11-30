# session-checkpoint-policy

<!-- study:begin -->
## Scope

Mounting this plugin beside one session-persistence backend makes an agent's work durable at three semantic barriers: before a model request is dispatched, before a top-level tool body can cause external effects, and before the next step derives its request. The caller observes nothing new in the request, the prompt, or the tool schemas — the plugin has no `Config`, no default export, no state of its own, and adds no events; its whole product surface is the timing of `ctx.sessions.flush` and the failure mode when that flush rejects (`vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:63`, `vendor/dsh-harness/packages/session/session-checkpoint-policy/README.md:12`). Persistence and checkpoint scheduling are deliberately separate plugins: the backend stores the log, this policy decides when the store must be durable (`vendor/dsh-harness/packages/session/session-checkpoint-policy/README.md:28`). `locale/*.json` carries only the catalogue title and is invisible to a plugin caller.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply(ctx)` | `ctx.plugin(checkpointPolicy)` beside a persistence backend | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:63` |
| Waterfall `llm/stream` | `ctx.llm.stream({ provider, model, messages, sessionId })` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:64` |
| Waterfall `tools/execute` | top-level tool dispatch through the registry pipeline | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:70` |
| Waterfall `agent/pre-step` | each step's pre-step derivation in the agent loop | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:79` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | request without a session id | delegates untouched; the adapter stream is constructed immediately and no `session/flush` fires | `if (options.sessionId === undefined) return next()` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:65` | `ctx.llm.stream({ provider: 'mock', model: 'mock', messages: [] })` records order `['adapter']` only (`tests/session-checkpoint-policy.spec.ts:79-86`) | default of the model boundary; one-shot calls leave `sessionId` unset (`vendor/dsh-harness/packages/llm/llm/src/types.ts:599`) |
| `B02` | request whose session id is not live | delegates untouched, no flush | `return session === undefined ? next() : afterCheckpoint(ctx, session, next)` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:67` | `sessionId: SessionId('detached')` yields order `['adapter']` (`tests/session-checkpoint-policy.spec.ts:88-97`) | the `session === undefined` arm returns the downstream stream itself: an id the store does not hold leaves nothing to flush |
| `B03` | live-session request checkpointed | `session/flush` settles before the downstream stream is even constructed, so the consumer's first chunk follows the durable write | `await ctx.sessions.flush(session)` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:35` | loop-built request with a live session records `['flush:start','flush:end','adapter']` (`tests/session-checkpoint-policy.spec.ts:56-77`) | no predicate on this line — it is the fall-through after both delegation shortcuts; the flush's batching semantics belong to `dsh-session` |
| `B04` | checkpoint rejection propagates (fail-closed) | the throwing boundary surfaces the flush error: a model stream drains as a rejection and the turn fails at pre-step; the adapter is never dispatched and no chunk is emitted | `if (failure !== undefined) throw failure.reason` | `vendor/dsh-harness/packages/core/session/src/index.ts:1437` | `ctx.on('session/flush', () => Promise.reject(new Error('disk unavailable')))` makes the drain reject `.toThrow('disk unavailable')` with order `[]` (`tests/session-checkpoint-policy.spec.ts:99-109`) | cross: `dsh-session` owns the rejection policy; local call sites are `src/index.ts:35` (stream) and `src/index.ts:80` (pre-step), neither wrapped in `try`; the pre-step half is documented at `README.md:52` but has no unit test |
| `B05` | tool dispatch not checkpointed (default) | `tools/execute` delegates immediately; the tool body runs with no flush, and a nested dispatch inherits the outer call's durability | `if (exec.agent === undefined \|\| exec.parent !== undefined) return next()` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:71` | nested dispatch with `parent: Symbol('outer')` leaves `flushes === 0` (`tests/session-checkpoint-policy.spec.ts:205-222`) | default of the tool boundary; `parent` is the executor-assigned `ToolExecutionToken` (`vendor/dsh-harness/packages/core/tools/src/contracts.ts:200`) |
| `B06` | top-level tool checkpointed | the flush is awaited before the tool body, so no external effect precedes the durable record of the call | `await ctx.sessions.flush(exec.agent.session)` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:72` | top-level `write` call records `['flush:start','flush:end','tool']` (`tests/session-checkpoint-policy.spec.ts:113-142`) | no predicate on this line either: reached only when `exec.agent` is set and `exec.parent` is not, and the flush is the selector throughout |
| `B07` | cancelled during the checkpoint | the caller gets the canonical result `Error: tool call aborted before dispatch`, `isError: true`, `code: 'ABORTED_BEFORE_DISPATCH'`; the tool body never runs | `if (exec.signal.aborted) return abortedBeforeDispatchResult()` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:73` | abort the signal while the flush gate is still pending (`tests/session-checkpoint-policy.spec.ts:144-183`) | result literal built locally at `src/index.ts:41-50`; code from `vendor/dsh-harness/packages/core/tools/src/contracts.ts:268`; the abort check runs after the flush, so a rejection wins (see `B08`) |
| `B08` | tool checkpoint rejected | the caller gets an error result `Error: <flush message>`, `isError: true`, and the tool body does not run | `await ctx.sessions.flush(exec.agent.session)` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:72` | flush rejects `disk unavailable` → `{ isError: true }` with text `Error: disk unavailable`, body skipped (`tests/session-checkpoint-policy.spec.ts:185-203`) | no local predicate: rejection of this same await is the selector, and the executor converts it at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:329-330` |
| `B09` | step boundary checkpointed (pre-step, only path) | everything the preceding step committed — its response and ordered tool results — is durable before the next request is derived; the first step's call flushes prompt intake | `await ctx.sessions.flush(agent.session)` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:80` | `agent/pre-step` waterfall flushes the agent's session (`tests/session-checkpoint-policy.spec.ts:224-236`) | unconditional, with no predicate at any step and no skip-first-step guard despite the comment at `src/index.ts:77-78`; a rejection fails the turn via the same throw as `B04` |
| `B10` | activation gated on four services | the plugin stays inert — no listeners at any boundary — until `llm`, `sessionPersistence`, `sessions`, and `tools` are all present | `export const inject = ['llm', 'sessionPersistence', 'sessions', 'tools']` | `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:18` | composing the profile with no persistence backend loads nothing that flushes | mode/config; `sessionPersistence` is required only for presence — every flush goes through `ctx.sessions` (`src/index.ts:35`, `72`, `80`) |

## Selection paths

```mermaid
flowchart TD
  E0(["ctx.plugin(checkpointPolicy) — vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:63"])
  P9{"export const inject = ['llm', 'sessionPersistence', 'sessions', 'tools']<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:18"}
  B10["B10 activation gated on four services"]
  E1(["ctx.llm.stream(...) — vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:64"])
  P1{"if (options.sessionId === undefined) return next()<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:65"}
  B01["B01 request without a session id"]
  P2{"return session === undefined ? next() : afterCheckpoint(ctx, session, next)<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:67"}
  B02["B02 request whose session id is not live"]
  P3{"await ctx.sessions.flush(session)<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:35"}
  P4{"if (failure !== undefined) throw failure.reason<br/>vendor/dsh-harness/packages/core/session/src/index.ts:1437"}
  B03["B03 live-session request checkpointed"]
  B04["B04 checkpoint rejection propagates (fail-closed)"]
  E2(["top-level tool dispatch — vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:70"])
  P5{"if (exec.agent === undefined || exec.parent !== undefined) return next()<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:71"}
  B05["B05 tool dispatch not checkpointed (default)"]
  P6{"await ctx.sessions.flush(exec.agent.session)<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:72"}
  P7{"if (exec.signal.aborted) return abortedBeforeDispatchResult()<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:73"}
  B06["B06 top-level tool checkpointed"]
  B07["B07 cancelled during the checkpoint"]
  B08["B08 tool checkpoint rejected"]
  E3(["agent/pre-step — vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:79"])
  P8{"await ctx.sessions.flush(agent.session)<br/>vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:80"}
  B09["B09 step boundary checkpointed (pre-step, only path)"]

  E0 --> P9
  P9 -- "no" --> B10
  P9 -- "yes" --> E1
  P9 -- "yes" --> E2
  P9 -- "yes" --> E3
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "next()" --> B02
  P2 -- "afterCheckpoint" --> P3
  P3 --> P4
  P4 -- "no" --> B03
  P4 -- "yes" --> B04
  E2 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "resolves" --> P7
  P6 -- "rejects" --> B08
  P7 -- "yes" --> B07
  P7 -- "no" --> B06
  E3 --> P8
  P8 -- "resolves" --> B09
  P8 -- "rejects" --> B04
```

## Invariants and traps

- The checkpoint is lazy: `afterCheckpoint` returns an async generator, so a caller that obtains the stream and never iterates it performs no flush — durability is attached to consumption, not to calling `ctx.llm.stream` — `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:34-37`.
- `ctx.sessions.flush(session)` is awaited before `yield* next()`, so the adapter's first chunk cannot precede the durable write; hoisting `yield*` above the await removes the guarantee while every test that does not gate the flush still passes — `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:35-36`.
- On the tool boundary the flush precedes the abort check, so cancellation observed during the flush returns `ABORTED_BEFORE_DISPATCH` instead of running the body; a rejection at line 72 wins over the abort at line 73 because the `await` throws first — `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:72-73`.
- Nested dispatches deliberately skip the checkpoint (`exec.parent !== undefined`), so a nested call with no enclosing top-level dispatch is never checkpointed at all — `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:71`.
- `flush` rejects for a session the store no longer holds, so handing the policy a session object that was detached turns a checkpoint into an error rather than a silent no-op — `vendor/dsh-harness/packages/core/session/src/index.ts:1445`.
- `ctx.sessions.flush` is the single flush entry point; it captures the store-owned carrier, so dispatching `ctx.parallel('session/flush', …)` directly bypasses that carrier's listeners — `vendor/dsh-harness/packages/core/session/src/index.ts:1410-1416`.
- The plugin must keep the function-plugin namespace shape: no `default` export, `name`/`inject`/`apply` named exports only. A default export makes the Loader discard `inject`, and the policy silently never installs — asserted at `vendor/dsh-harness/packages/session/session-checkpoint-policy/tests/session-checkpoint-policy.spec.ts:261-269`, enforced by `vendor/dsh-harness/packages/AGENTS.md` plugin-export rule.
- Every listener is registered through `ctx.on` inside `apply`, so disposing the owning fiber removes all three wrappers — `vendor/dsh-harness/packages/session/session-checkpoint-policy/src/index.ts:64-82`, asserted at `tests/session-checkpoint-policy.spec.ts:239-259`.

## Verify

```
pnpm vitest run packages/session/session-checkpoint-policy/tests/session-checkpoint-policy.spec.ts
pnpm vitest run packages/session/session-checkpoint-policy/tests/crash-recovery.e2e.ts
pnpm run typecheck
```

The crash spec SIGKILLs `tests/fixtures/crash-child.ts` at a request or tool failpoint and replays the durable JSONL log; it self-skips on `win32` (`tests/crash-recovery.e2e.ts:91`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/session-checkpoint-policy`
<!-- study:end -->
